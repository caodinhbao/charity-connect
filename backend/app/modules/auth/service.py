"""Nghiệp vụ tài khoản. Module khác dùng `dependencies.py` để xác thực; từ file này
chỉ dùng hàm đọc như `get_full_names`."""

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.errors import ConflictError, ForbiddenError, UnauthorizedError
from app.core.security import hash_password, verify_password
from app.modules.audit.service import record_audit
from app.modules.auth.models import User, UserRole
from app.modules.auth.schemas import RegisterIn


def get_full_names(db: Session, user_ids: set[int]) -> dict[int, str]:
    """{id: họ tên} – cho module khác hiển thị tên (vd. danh sách người ủng hộ)."""
    if not user_ids:
        return {}
    rows = db.execute(select(User.id, User.full_name).where(User.id.in_(user_ids)))
    return {uid: name for uid, name in rows}


def get_user_by_email(db: Session, email: str) -> User | None:
    return db.scalar(select(User).where(func.lower(User.email) == email.strip().lower()))


def register_user(db: Session, data: RegisterIn, ip_address: str | None = None) -> User:
    """Tạo tài khoản vai trò `user`. Admin chỉ tạo bằng lệnh `create_admin`."""
    if get_user_by_email(db, data.email):
        raise ConflictError("Email đã được sử dụng", code="email_taken")

    user = User(
        email=data.email,
        password_hash=hash_password(data.password),
        full_name=data.full_name,
        phone=data.phone,
        role=UserRole.USER,
    )
    db.add(user)
    try:
        db.flush()
    except IntegrityError:  # hai request đăng ký cùng email cùng lúc
        db.rollback()
        raise ConflictError("Email đã được sử dụng", code="email_taken") from None

    record_audit(
        db,
        actor_id=user.id,
        action="user.register",
        entity_type="user",
        entity_id=user.id,
        after={"email": user.email, "role": user.role},
        ip_address=ip_address,
    )
    db.commit()
    db.refresh(user)
    return user


def authenticate(db: Session, email: str, password: str) -> User:
    """Trả user nếu đúng email + mật khẩu và tài khoản đang hoạt động."""
    user = get_user_by_email(db, email)
    # Luôn chạy verify (kể cả khi không có user) để không lộ email nào đã tồn tại
    if not verify_password(password, user.password_hash if user else None) or user is None:
        raise UnauthorizedError("Email hoặc mật khẩu không đúng", code="invalid_credentials")
    if not user.is_active:
        raise ForbiddenError("Tài khoản đã bị vô hiệu hoá", code="account_disabled")
    return user
