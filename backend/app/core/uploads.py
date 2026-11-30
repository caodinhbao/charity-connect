"""Nhận và lưu file upload có kiểm soát (NFR-SEC-03).

- Loại file xác định bằng **nội dung** (magic bytes), không tin tên file hay
  Content-Type do trình duyệt gửi.
- Giới hạn dung lượng: đọc tối đa `MAX_UPLOAD_MB` + 1 byte rồi dừng.
- Tên file lưu trên đĩa là chuỗi ngẫu nhiên, không dùng tên người dùng đặt.
- Thư mục upload không được phục vụ tĩnh; module tự trả file qua API có kiểm tra quyền.

Cách dùng trong service:

    upload = read_upload(file)                       # ném BadRequestError nếu sai
    stored = save_file("profiles", upload)           # → "profiles/ab12….pdf"
    ...
    path = file_path(stored)                         # đường dẫn thật để FileResponse
    delete_file(stored)
"""

import secrets
from dataclasses import dataclass
from pathlib import Path

from fastapi import UploadFile

from app.core.config import get_settings
from app.core.errors import BadRequestError

CHUNK_SIZE = 64 * 1024

# content_type → (đuôi file, các chữ ký đầu file hợp lệ)
FILE_SIGNATURES: dict[str, tuple[str, tuple[bytes, ...]]] = {
    "image/jpeg": ("jpg", (b"\xff\xd8\xff",)),
    "image/png": ("png", (b"\x89PNG\r\n\x1a\n",)),
    "application/pdf": ("pdf", (b"%PDF-",)),
}
ALLOWED_TYPES_LABEL = "JPG, PNG, PDF"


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


def _root() -> Path:
    return Path(get_settings().upload_dir).resolve()


def file_path(stored_name: str) -> Path:
    """Đường dẫn tuyệt đối của file đã lưu; chặn mọi đường dẫn thoát khỏi thư mục upload."""
    root = _root()
    path = (root / stored_name).resolve()
    if not path.is_relative_to(root):
        raise BadRequestError("Đường dẫn file không hợp lệ")
    return path


def save_file(subdir: str, upload: Upload) -> str:
    """Ghi file, trả tên lưu tương đối (dạng `<subdir>/<ngẫu nhiên>.<đuôi>`) để lưu DB."""
    stored_name = f"{subdir}/{secrets.token_hex(16)}.{upload.extension}"
    path = file_path(stored_name)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(upload.data)
    return stored_name


def delete_file(stored_name: str) -> None:
    file_path(stored_name).unlink(missing_ok=True)
