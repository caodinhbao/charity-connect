"""Băm mật khẩu (bcrypt) và tạo/kiểm tra JWT."""

from datetime import datetime, timedelta, timezone
from typing import Any

import bcrypt
import jwt

from app.core.config import get_settings

JWT_ALGORITHM = "HS256"

# bcrypt chỉ dùng 72 byte đầu của mật khẩu; schema đăng ký chặn mật khẩu dài hơn
BCRYPT_MAX_BYTES = 72

# Hash giả để so sánh khi email không tồn tại → thời gian phản hồi như nhau,
# không đoán được email nào đã đăng ký (timing attack)
_DUMMY_HASH = bcrypt.hashpw(b"dummy-password", bcrypt.gensalt()).decode()


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode()


def verify_password(password: str, password_hash: str | None) -> bool:
    """So sánh mật khẩu với hash. `password_hash=None` vẫn tốn thời gian như thật."""
    target = (password_hash or _DUMMY_HASH).encode()
    candidate = password.encode("utf-8")[:BCRYPT_MAX_BYTES]
    try:
        ok = bcrypt.checkpw(candidate, target)
    except ValueError:  # hash hỏng
        return False
    return ok and password_hash is not None


def create_access_token(user_id: int, role: str, expires_minutes: int | None = None) -> str:
    settings = get_settings()
    now = datetime.now(timezone.utc)
    minutes = expires_minutes if expires_minutes is not None else settings.jwt_expire_minutes
    payload = {
        "sub": str(user_id),
        "role": role,  # chỉ để FE hiển thị; BE luôn đọc role từ DB
        "iat": now,
        "exp": now + timedelta(minutes=minutes),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=JWT_ALGORITHM)


def decode_access_token(token: str) -> dict[str, Any]:
    """Trả payload nếu token hợp lệ và chưa hết hạn, ngược lại ném `jwt.PyJWTError`."""
    return jwt.decode(
        token,
        get_settings().jwt_secret,
        algorithms=[JWT_ALGORITHM],
        options={"require": ["sub", "exp"]},
    )
