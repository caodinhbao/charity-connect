"""Định dạng lỗi API thống nhất (NFR-MAI-02, FR-AUD-04).

Mọi lỗi trả về dạng:

    {"error": {"code": "not_found", "message": "...", "details": null}}

Trong service, ném lỗi nghiệp vụ bằng các lớp bên dưới thay vì HTTPException:

    raise NotFoundError("Không tìm thấy chiến dịch")
    raise ConflictError("Hồ sơ đã có chiến dịch đang mở", code="campaign_already_open")
"""

import logging
from typing import Any

from fastapi import FastAPI, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

logger = logging.getLogger(__name__)


class AppError(Exception):
    """Lỗi nghiệp vụ có mã ổn định để frontend xử lý theo `code`."""

    status_code: int = 400
    code: str = "bad_request"
    message: str = "Yêu cầu không hợp lệ"

    def __init__(
        self,
        message: str | None = None,
        *,
        code: str | None = None,
        details: Any = None,
    ) -> None:
        self.message = message or self.message
        self.code = code or self.code
        self.details = details
        super().__init__(self.message)


class BadRequestError(AppError):
    status_code, code, message = 400, "bad_request", "Yêu cầu không hợp lệ"


class UnauthorizedError(AppError):
    status_code, code, message = 401, "unauthorized", "Bạn cần đăng nhập"


class ForbiddenError(AppError):
    status_code, code, message = 403, "forbidden", "Bạn không có quyền thực hiện thao tác này"


class NotFoundError(AppError):
    status_code, code, message = 404, "not_found", "Không tìm thấy dữ liệu"


class ConflictError(AppError):
    """Xung đột trạng thái, ví dụ chuyển trạng thái sai thứ tự hoặc dữ liệu trùng."""

    status_code, code, message = 409, "conflict", "Dữ liệu xung đột với trạng thái hiện tại"


class TooManyRequestsError(AppError):
    status_code, code, message = 429, "too_many_requests", "Bạn thao tác quá nhanh, vui lòng thử lại sau"


class ServiceUnavailableError(AppError):
    """Dịch vụ bên ngoài (LLM…) lỗi hoặc quá thời gian – FE hiện nút thử lại."""

    status_code, code, message = 503, "service_unavailable", "Dịch vụ tạm thời gián đoạn, vui lòng thử lại"


_HTTP_CODES = {
    400: "bad_request",
    401: "unauthorized",
    403: "forbidden",
    404: "not_found",
    405: "method_not_allowed",
    409: "conflict",
    413: "payload_too_large",
    415: "unsupported_media_type",
    429: "too_many_requests",
}


def error_body(code: str, message: str, details: Any = None) -> dict[str, Any]:
    return {"error": {"code": code, "message": message, "details": details}}


async def _app_error_handler(_: Request, exc: AppError) -> JSONResponse:
    return JSONResponse(
        status_code=exc.status_code,
        content=jsonable_encoder(error_body(exc.code, exc.message, exc.details)),
    )


async def _http_error_handler(_: Request, exc: StarletteHTTPException) -> JSONResponse:
    code = _HTTP_CODES.get(exc.status_code, "http_error")
    message = exc.detail if isinstance(exc.detail, str) else code
    return JSONResponse(
        status_code=exc.status_code,
        content=error_body(code, message),
        headers=getattr(exc, "headers", None),
    )


async def _validation_error_handler(_: Request, exc: RequestValidationError) -> JSONResponse:
    details = [
        {
            # Bỏ phần "body"/"query"/"path" ở đầu để frontend map thẳng vào tên trường
            "field": ".".join(str(p) for p in err["loc"][1:]) or str(err["loc"][0]),
            "location": err["loc"][0],
            # Lỗi tự viết trong validator (raise ValueError("...")) bị Pydantic thêm tiền tố
            "message": err["msg"].removeprefix("Value error, "),
            "type": err["type"],
        }
        for err in exc.errors()
    ]
    return JSONResponse(
        status_code=422,
        content=error_body("validation_error", "Dữ liệu không hợp lệ", details),
    )


async def _unhandled_error_handler(request: Request, exc: Exception) -> JSONResponse:
    # Ghi log đầy đủ ở server, không trả chi tiết lỗi nội bộ ra ngoài (F03)
    logger.exception("Unhandled error on %s %s", request.method, request.url.path)
    return JSONResponse(
        status_code=500,
        content=error_body("internal_error", "Đã có lỗi xảy ra, vui lòng thử lại sau"),
    )


def register_error_handlers(app: FastAPI) -> None:
    app.add_exception_handler(AppError, _app_error_handler)
    app.add_exception_handler(StarletteHTTPException, _http_error_handler)
    app.add_exception_handler(RequestValidationError, _validation_error_handler)
    app.add_exception_handler(Exception, _unhandled_error_handler)
