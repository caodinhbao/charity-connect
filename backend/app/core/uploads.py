"""Nhận và lưu file upload có kiểm soát (NFR-SEC-03).

- Loại file xác định bằng **nội dung** (magic bytes), không tin tên file hay
  Content-Type do trình duyệt gửi.
- Giới hạn dung lượng: đọc tối đa `MAX_UPLOAD_MB` + 1 byte rồi dừng.
- Tên file lưu là chuỗi ngẫu nhiên, không dùng tên người dùng đặt.
- File KHÔNG có link công khai: module tự trả file qua API sau khi kiểm tra quyền.

Nơi lưu (F04):
- `CLOUDINARY_URL` trống → ổ đĩa, thư mục `UPLOAD_DIR` (dev, test, Docker có volume).
- Có `CLOUDINARY_URL` → Cloudinary, kiểu `authenticated` (không ai xem được nếu không có link
  ký); backend tự tải về rồi trả cho người dùng. Dùng khi hosting không có ổ đĩa bền (Render free).
Tên lưu có tiền tố `cld:` cho file trên Cloudinary → đổi nơi lưu thì file cũ vẫn đọc được.

Cách dùng trong service:

    upload = read_upload(file)                       # ném BadRequestError nếu sai
    stored = save_file("profiles", upload)           # → "profiles/ab12….pdf" hoặc "cld:profiles/…"
    data = read_file(stored)                         # bytes, hoặc None nếu file không còn
    delete_file(stored)
"""

import logging
import secrets
import urllib.error
import urllib.request
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urlparse

from fastapi import UploadFile

from app.core.config import get_settings
from app.core.errors import BadRequestError, ServiceUnavailableError

logger = logging.getLogger(__name__)

CHUNK_SIZE = 64 * 1024
CLOUD_PREFIX = "cld:"

# content_type → (đuôi file, các chữ ký đầu file hợp lệ)
FILE_SIGNATURES: dict[str, tuple[str, tuple[bytes, ...]]] = {
    "image/jpeg": ("jpg", (b"\xff\xd8\xff",)),
    "image/png": ("png", (b"\x89PNG\r\n\x1a\n",)),
    "application/pdf": ("pdf", (b"%PDF-",)),
}
ALLOWED_TYPES_LABEL = "JPG, PNG, PDF"
_EXT_TYPES = {ext: ct for ct, (ext, _) in FILE_SIGNATURES.items()}


@dataclass(frozen=True)
class Upload:
    data: bytes
    content_type: str
    extension: str
    original_name: str

    @property
    def size(self) -> int:
        return len(self.data)


def detect_type(data: bytes) -> str | None:
    """Trả content_type theo chữ ký đầu file, hoặc None nếu không thuộc loại cho phép."""
    for content_type, (_, signatures) in FILE_SIGNATURES.items():
        if any(data.startswith(sig) for sig in signatures):
            return content_type
    return None


def _clean_name(name: str | None) -> str:
    # Chỉ giữ phần tên (bỏ đường dẫn), cắt độ dài – dùng để hiển thị, không dùng để lưu
    base = (name or "").replace("\\", "/").rsplit("/", 1)[-1].strip()
    return (base or "file")[:255]


def read_upload(file: UploadFile, max_bytes: int | None = None) -> Upload:
    max_bytes = max_bytes or get_settings().max_upload_mb * 1024 * 1024

    chunks, total = [], 0
    while chunk := file.file.read(CHUNK_SIZE):
        total += len(chunk)
        if total > max_bytes:
            raise BadRequestError(
                f"File vượt quá {max_bytes // (1024 * 1024)} MB",
                code="file_too_large",
                details={"max_bytes": max_bytes},
            )
        chunks.append(chunk)
    data = b"".join(chunks)

    if not data:
        raise BadRequestError("File rỗng", code="file_empty")

    content_type = detect_type(data)
    if content_type is None:
        raise BadRequestError(
            f"Chỉ chấp nhận file {ALLOWED_TYPES_LABEL}",
            code="file_type_not_allowed",
            details={"allowed": list(FILE_SIGNATURES)},
        )

    return Upload(
        data=data,
        content_type=content_type,
        extension=FILE_SIGNATURES[content_type][0],
        original_name=_clean_name(file.filename),
    )


def media_type(stored_name: str) -> str:
    """Content-Type theo đuôi tên lưu (tên lưu do hệ thống đặt, đuôi lấy từ nội dung file)."""
    return _EXT_TYPES.get(stored_name.rsplit(".", 1)[-1].lower(), "application/octet-stream")


# --- Ổ đĩa ---------------------------------------------------------------------------------


def _root() -> Path:
    return Path(get_settings().upload_dir).resolve()


def file_path(stored_name: str) -> Path:
    """Đường dẫn tuyệt đối của file lưu trên đĩa; chặn mọi đường dẫn thoát khỏi thư mục upload."""
    root = _root()
    path = (root / stored_name).resolve()
    if not path.is_relative_to(root):
        raise BadRequestError("Đường dẫn file không hợp lệ")
    return path


# --- Cloudinary ----------------------------------------------------------------------------

_STORAGE_DOWN = "Kho lưu file tạm thời gián đoạn, vui lòng thử lại"


def _cloudinary():
    """Cấu hình SDK từ CLOUDINARY_URL (cloudinary://<api_key>:<api_secret>@<cloud_name>)."""
    import cloudinary

    url = urlparse(get_settings().cloudinary_url)
    if url.scheme != "cloudinary" or not (url.username and url.password and url.hostname):
        raise RuntimeError("CLOUDINARY_URL phải có dạng cloudinary://<key>:<secret>@<cloud_name>")
    cloudinary.config(cloud_name=url.hostname, api_key=url.username, api_secret=url.password,
                      secure=True)
    return cloudinary


def _public_id(stored_name: str) -> str:
    folder = get_settings().cloudinary_folder.strip("/")
    return f"{folder}/{stored_name.removeprefix(CLOUD_PREFIX)}"


def _cloud_save(name: str, data: bytes) -> None:
    import cloudinary.uploader

    _cloudinary()
    try:
        cloudinary.uploader.upload(
            data, public_id=_public_id(name), resource_type="raw", type="authenticated",
            overwrite=False, timeout=30,
        )
    except Exception as exc:  # SDK ném nhiều loại lỗi mạng/API khác nhau
        logger.warning("Cloudinary upload lỗi: %s", type(exc).__name__)
        raise ServiceUnavailableError(_STORAGE_DOWN, code="storage_unavailable") from exc


def _cloud_read(stored_name: str) -> bytes | None:
    import cloudinary.utils

    _cloudinary()
    url, _ = cloudinary.utils.cloudinary_url(
        _public_id(stored_name), resource_type="raw", type="authenticated", sign_url=True,
    )
    try:
        with urllib.request.urlopen(url, timeout=30) as res:  # noqa: S310 – URL do SDK tạo
            return res.read()
    except urllib.error.HTTPError as exc:
        if exc.code == 404:
            return None
        raise ServiceUnavailableError(_STORAGE_DOWN, code="storage_unavailable") from exc
    except (urllib.error.URLError, TimeoutError) as exc:
        raise ServiceUnavailableError(_STORAGE_DOWN, code="storage_unavailable") from exc


def _cloud_delete(stored_name: str) -> None:
    import cloudinary.uploader

    _cloudinary()
    try:
        cloudinary.uploader.destroy(_public_id(stored_name), resource_type="raw",
                                    type="authenticated", invalidate=True)
    except Exception as exc:
        # Xoá lỗi chỉ để lại file mồ côi, không chặn nghiệp vụ
        logger.warning("Cloudinary xoá file lỗi: %s", type(exc).__name__)


# --- API dùng chung ------------------------------------------------------------------------


def use_cloud() -> bool:
    return bool(get_settings().cloudinary_url)


def save_file(subdir: str, upload: Upload) -> str:
    """Lưu file, trả tên lưu (dạng `<subdir>/<ngẫu nhiên>.<đuôi>`, có `cld:` nếu ở Cloudinary)."""
    name = f"{subdir}/{secrets.token_hex(16)}.{upload.extension}"
    if use_cloud():
        _cloud_save(name, upload.data)
        return CLOUD_PREFIX + name
    path = file_path(name)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(upload.data)
    return name


def read_file(stored_name: str) -> bytes | None:
    """Nội dung file, hoặc None nếu không còn (bị xoá, ổ đĩa tạm bị làm mới…)."""
    if stored_name.startswith(CLOUD_PREFIX):
        return _cloud_read(stored_name)
    path = file_path(stored_name)
    return path.read_bytes() if path.is_file() else None


def delete_file(stored_name: str) -> None:
    if stored_name.startswith(CLOUD_PREFIX):
        _cloud_delete(stored_name)
    else:
        file_path(stored_name).unlink(missing_ok=True)


def file_response(data: bytes, content_type: str, filename: str | None = None, *,
                  attachment: bool = True, private: bool = True):
    """Response trả file: tải về (attachment) để trình duyệt không chạy nội dung lạ; nosniff."""
    from urllib.parse import quote

    from starlette.responses import Response

    headers = {
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store" if private else "public, max-age=300",
    }
    if filename:
        kind = "attachment" if attachment else "inline"
        headers["Content-Disposition"] = f"{kind}; filename*=utf-8''{quote(filename)}"
    return Response(content=data, media_type=content_type, headers=headers)
