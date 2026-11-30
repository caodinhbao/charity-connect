"""Dependency kiểm tra đăng nhập/quyền – module khác import từ đây.

    from app.modules.auth.dependencies import get_current_user, require_admin

    @router.post("", dependencies=[Depends(require_admin)])           # chỉ cần chặn
    def create_campaign(..., admin: User = Depends(require_admin)):   # cần dùng user

Token gửi qua header `Authorization: Bearer <access_token>`.
Quyền luôn đọc từ DB mỗi request: khoá tài khoản hoặc hạ quyền có hiệu lực ngay,
không phải chờ token hết hạn.
"""

import jwt
from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.errors import ForbiddenError, UnauthorizedError
from app.core.security import decode_access_token
from app.modules.auth.models import User, UserRole

# auto_error=False để tự trả lỗi theo định dạng chung thay vì lỗi mặc định của FastAPI
bearer_scheme = HTTPBearer(auto_error=False, description="Access token từ /api/v1/auth/login")


def _user_from_token(db: Session, credentials: HTTPAuthorizationCredentials | None) -> User:
    if credentials is None:
        raise UnauthorizedError("Bạn cần đăng nhập")
    try:
        payload = decode_access_token(credentials.credentials)
        user_id = int(payload["sub"])
    except jwt.ExpiredSignatureError:
        raise UnauthorizedError("Phiên đăng nhập đã hết hạn", code="token_expired") from None
    except (jwt.PyJWTError, KeyError, ValueError):
        raise UnauthorizedError("Token không hợp lệ", code="invalid_token") from None

    user = db.get(User, user_id)
    if user is None:
        raise UnauthorizedError("Token không hợp lệ", code="invalid_token")
    if not user.is_active:
        raise ForbiddenError("Tài khoản đã bị vô hiệu hoá", code="account_disabled")
    return user


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    """Bắt buộc đăng nhập. Không có/sai token → 401; tài khoản bị khoá → 403."""
    return _user_from_token(db, credentials)


def get_optional_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User | None:
    """Cho phép khách. Có token hợp lệ → trả user; không gửi token → None; token sai → 401."""
    if credentials is None:
        return None
    return _user_from_token(db, credentials)


def require_admin(user: User = Depends(get_current_user)) -> User:
    """Chỉ Admin. User thường → 403."""
    if user.role != UserRole.ADMIN:
        raise ForbiddenError("Chỉ Admin được thực hiện thao tác này")
    return user
