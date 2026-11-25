"""Model người dùng.

Module `auth` thuộc TV1. Bảng `users` được TV2 tạo trong migration đầu tiên (B02)
để các module khác có khoá ngoại; TV1 bổ sung cột qua migration mới khi làm B04.
"""

import enum

from sqlalchemy import BigInteger, Boolean, Enum, Index, String, func, true
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base
from app.core.models import TimestampMixin


class UserRole(str, enum.Enum):
    # Nhà hảo tâm và người cần giúp đỡ dùng chung vai trò `user`:
    # một tài khoản có thể vừa quyên góp vừa nộp hồ sơ.
    USER = "user"
    ADMIN = "admin"


class User(TimestampMixin, Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    email: Mapped[str] = mapped_column(String(255), nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    full_name: Mapped[str] = mapped_column(String(150), nullable=False)
    phone: Mapped[str | None] = mapped_column(String(20))
    role: Mapped[UserRole] = mapped_column(
        Enum(
            UserRole,
            name="user_role",
            values_callable=lambda e: [m.value for m in e],
        ),
        nullable=False,
        server_default=UserRole.USER.value,
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default=true()
    )

    __table_args__ = (
        # Email không phân biệt hoa thường: "A@x.com" và "a@x.com" là một tài khoản
        Index("uq_users_email_lower", func.lower(email), unique=True),
    )
