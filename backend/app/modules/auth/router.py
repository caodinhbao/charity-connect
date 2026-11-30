from fastapi import APIRouter, Depends, Request, status
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.db import get_db
from app.core.security import create_access_token
from app.modules.audit.service import client_ip
from app.modules.auth import service
from app.modules.auth.dependencies import get_current_user
from app.modules.auth.models import User
from app.modules.auth.schemas import LoginIn, RegisterIn, TokenOut, UserOut

router = APIRouter()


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
    },
)
def login(data: LoginIn, db: Session = Depends(get_db)) -> TokenOut:
    user = service.authenticate(db, data.email, data.password)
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
