"""Lớp bảo vệ HTTP chung cho mọi response (F03).

- Header bảo mật: không cho nhúng iframe (clickjacking), không đoán kiểu nội dung,
  không gửi Referer (URL sandbox chứa mã thanh toán), CSP chặt cho API/trang sandbox.
- Response có dữ liệu riêng (request kèm token) → `Cache-Control: no-store`: máy dùng chung
  không lưu lại hồ sơ / lịch sử quyên góp trong cache trình duyệt.
- Production (HTTPS sau proxy) → HSTS.
- Request quá lớn (theo Content-Length) → 413 trước khi đọc body.
"""

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from app.core.config import get_settings
from app.core.errors import error_body

# Trang sandbox chỉ có style nội tuyến + form POST về chính backend; API trả JSON/file.
API_CSP = "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"
# Swagger UI (/docs, /redoc) tải script từ CDN → không áp CSP chặt cho các trang này
_DOCS_PATHS = ("/docs", "/redoc")

SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    # Không đặt Cross-Origin-Resource-Policy: FE và API trên Render là 2 site khác nhau
    # (onrender.com thuộc Public Suffix List) → ảnh bìa <img> sẽ bị chặn.
}


def install(app: FastAPI) -> None:
    settings = get_settings()
    max_bytes = settings.max_request_mb * 1024 * 1024
    hsts = settings.environment == "production"

    @app.middleware("http")
    async def http_security(request: Request, call_next):
        length = request.headers.get("content-length")
        if length is not None:
            try:
                too_big = int(length) > max_bytes
            except ValueError:
                return JSONResponse(status_code=400, content=error_body("bad_request", "Content-Length không hợp lệ"))
            if too_big:
                return JSONResponse(
                    status_code=413,
                    content=error_body(
                        "payload_too_large",
                        f"Dữ liệu gửi lên vượt quá {settings.max_request_mb} MB",
                        {"max_bytes": max_bytes},
                    ),
                )

        response = await call_next(request)

        for name, value in SECURITY_HEADERS.items():
            response.headers.setdefault(name, value)
        if not request.url.path.startswith(_DOCS_PATHS):
            response.headers.setdefault("Content-Security-Policy", API_CSP)
        if "authorization" in request.headers and "cache-control" not in response.headers:
            response.headers["Cache-Control"] = "no-store"
        if hsts:
            response.headers.setdefault("Strict-Transport-Security", "max-age=31536000")
        return response
