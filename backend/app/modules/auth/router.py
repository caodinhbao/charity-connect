from fastapi import APIRouter, Depends, Request, status
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.db import get_db
from app.core.errors import TooManyRequestsError, UnauthorizedError
from app.core.ratelimit import RateLimiter
from app.core.security import create_access_token
from app.modules.audit.service import client_ip
from app.modules.auth import service
from app.modules.auth.dependencies import get_current_user
from app.modules.auth.models import User
from app.modules.auth.schemas import LoginIn, RegisterIn, TokenOut, UserOut

router = APIRouter()

_settings = get_settings()
login_limiter = RateLimiter(_settings.login_max_failures, _settings.login_lockout_minutes * 60)


def _token_response(user: User) -> TokenOut:
    minutes = get_settings().jwt_expire_minutes
    return TokenOut(
        access_token=create_access_token(user.id, user.role.value, minutes),
        expires_in=minutes * 60,
        user=UserOut.model_validate(user),
    )


@router.post(
    "/register",
    response_model=TokenOut,
    status_code=status.HTTP_201_CREATED,
    summary="Đăng ký tài khoản (vai trò user) và đăng nhập luôn",
    responses={409: {"description": "`email_taken`"}, 422: {"description": "Dữ liệu sai"}},
)
def register(data: RegisterIn, request: Request, db: Session = Depends(get_db)) -> TokenOut:
    user = service.register_user(db, data, ip_address=client_ip(request))
    return _token_response(user)


@router.post(
    "/login",
    response_model=TokenOut,
    summary="Đăng nhập bằng email + mật khẩu",
    responses={
        401: {"description": "`invalid_credentials`"},
        403: {"description": "`account_disabled`"},
        429: {"description": "`too_many_login_attempts` – sai quá 5 lần / 15 phút (IP + email)"},
    },
)
def login(data: LoginIn, request: Request, db: Session = Depends(get_db)) -> TokenOut:
    # Chỉ đếm lần SAI, theo IP + email: người dùng thật không bị chặn khi đăng nhập đúng,
    # kẻ dò mật khẩu bị khoá tạm (F03). Đổi IP thì vẫn bị giới hạn theo từng IP.
    key = f"{client_ip(request)}|{data.email.strip().lower()}"
    wait = login_limiter.blocked(key)
    if wait is not None:
        raise TooManyRequestsError(
            "Bạn đã nhập sai quá nhiều lần, vui lòng thử lại sau ít phút",
            code="too_many_login_attempts",
            details={"retry_after": wait},
        )
    try:
        user = service.authenticate(db, data.email, data.password)
    except UnauthorizedError:
        login_limiter.record(key)
        raise
    login_limiter.clear(key)
    return _token_response(user)


@router.get(
    "/me",
    response_model=UserOut,
    summary="Thông tin người đang đăng nhập",
    responses={401: {"description": "Chưa đăng nhập / token sai / hết hạn"}},
)
def me(user: User = Depends(get_current_user)) -> User:
    return user


# Đăng xuất: JWT không lưu phía server, FE chỉ cần xoá token đã lưu.
