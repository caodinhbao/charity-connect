"""Tạo tài khoản Admin (hoặc nâng user có sẵn lên Admin).

API đăng ký chỉ tạo vai trò `user`, nên Admin được tạo bằng lệnh này:

    python -m app.scripts.create_admin --email admin@example.com --name "Admin" --password "Admin12345"

Trong Docker:

    docker compose exec backend python -m app.scripts.create_admin --email ... --password ...
"""

import argparse
import sys

from pydantic import ValidationError

from app.core.db import SessionLocal
from app.core.security import hash_password
from app.modules.audit.service import record_audit
from app.modules.auth.models import User, UserRole
from app.modules.auth.schemas import RegisterIn
from app.modules.auth.service import get_user_by_email


def create_admin(db, email: str, password: str, full_name: str) -> tuple[User, bool]:
    """Trả (user, created). User đã tồn tại → nâng quyền Admin, không đổi mật khẩu."""
    data = RegisterIn(email=email, password=password, full_name=full_name)
    user = get_user_by_email(db, data.email)
    created = user is None
    if created:
        user = User(
            email=data.email,
            password_hash=hash_password(data.password),
            full_name=data.full_name,
            role=UserRole.ADMIN,
        )
        db.add(user)
        db.flush()
        before = None
    else:
        before = {"role": user.role}
        user.role = UserRole.ADMIN
        user.is_active = True

    record_audit(
        db,
        actor_id=None,  # thao tác hệ thống, chạy từ dòng lệnh
        action="user.create_admin" if created else "user.promote_admin",
        entity_type="user",
        entity_id=user.id,
        before=before,
        after={"email": user.email, "role": UserRole.ADMIN},
    )
    db.commit()
    return user, created


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--email", required=True)
    parser.add_argument("--password", required=True, help="≥ 8 ký tự, có chữ và số")
    parser.add_argument("--name", default="Quản trị viên")
    args = parser.parse_args(argv)

    with SessionLocal() as db:
        try:
            user, created = create_admin(db, args.email, args.password, args.name)
        except ValidationError as exc:
            for err in exc.errors():
                print(f"Lỗi {'.'.join(map(str, err['loc']))}: {err['msg']}", file=sys.stderr)
            return 1

    verb = "Đã tạo" if created else "Đã nâng quyền"
    print(f"{verb} Admin: {user.email} (id={user.id})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
