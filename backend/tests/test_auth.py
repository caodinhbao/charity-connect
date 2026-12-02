from datetime import datetime, timedelta, timezone

import jwt
import pytest
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.core.config import Settings, get_settings
from app.core.db import get_db
from app.core.errors import register_error_handlers
from app.core.security import (
    JWT_ALGORITHM,
    create_access_token,
    hash_password,
    verify_password,
)
from app.modules.audit.service import list_entity_history
from app.modules.auth.dependencies import get_optional_user, require_admin
from app.modules.auth.models import User, UserRole
from app.scripts.create_admin import create_admin

REGISTER = "/api/v1/auth/register"
LOGIN = "/api/v1/auth/login"
ME = "/api/v1/auth/me"

VALID = {"email": "An.Nguyen@Example.com", "password": "matkhau123", "full_name": " Nguyễn An "}


def _auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


# --- Băm mật khẩu & JWT (không cần DB) ----------------------------------------


def test_password_hash_roundtrip():
    h = hash_password("matkhau123")
    assert h != "matkhau123"
    assert verify_password("matkhau123", h)
    assert not verify_password("sai-mat-khau1", h)


def test_verify_password_without_hash_is_false():
    assert verify_password("anything1", None) is False


def test_token_contains_user_and_expiry():
    token = create_access_token(7, "admin", expires_minutes=5)
    payload = jwt.decode(token, get_settings().jwt_secret, algorithms=[JWT_ALGORITHM])
    assert payload["sub"] == "7"
    assert payload["role"] == "admin"


def test_production_rejects_default_jwt_secret():
    with pytest.raises(ValidationError, match="JWT_SECRET"):
        Settings(environment="production", jwt_secret="change-me")
    with pytest.raises(ValidationError, match="PAYMENT_WEBHOOK_SECRET"):
        Settings(environment="production", jwt_secret="x" * 32)
    # hợp lệ
    Settings(environment="production", jwt_secret="x" * 32, payment_webhook_secret="y" * 32)


# --- Đăng ký ------------------------------------------------------------------



@pytest.mark.db
def test_register_returns_token_and_normalized_user(client, db_session):
    res = client.post(REGISTER, json=VALID)

    assert res.status_code == 201
    body = res.json()
    assert body["token_type"] == "bearer"
    assert body["expires_in"] == get_settings().jwt_expire_minutes * 60
    assert body["user"]["email"] == "an.nguyen@example.com"
    assert body["user"]["full_name"] == "Nguyễn An"
    assert body["user"]["role"] == "user"
    assert "password" not in res.text and "password_hash" not in res.text

    user = db_session.get(User, body["user"]["id"])
    assert user.password_hash != VALID["password"]
    assert [h.action for h in list_entity_history(db_session, "user", user.id)] == [
        "user.register"
    ]


@pytest.mark.db
def test_register_ignores_role_field(client):
    res = client.post(REGISTER, json={**VALID, "role": "admin"})
    assert res.status_code == 201
    assert res.json()["user"]["role"] == "user"


@pytest.mark.db
def test_register_duplicate_email_case_insensitive(client):
    assert client.post(REGISTER, json=VALID).status_code == 201

    res = client.post(REGISTER, json={**VALID, "email": "an.nguyen@EXAMPLE.com"})

    assert res.status_code == 409
    assert res.json()["error"]["code"] == "email_taken"


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("email", "khong-phai-email"),
        ("password", "ngan1"),
        ("password", "chicochu"),
        ("password", "12345678"),
        ("password", "a1" * 37),
        ("full_name", "   "),
        ("phone", "abc"),
    ],
)
def test_register_validation(field, value):
    from app.main import app

    res = TestClient(app).post(REGISTER, json={**VALID, field: value})

    assert res.status_code == 422
    assert res.json()["error"]["code"] == "validation_error"
    assert field in {d["field"] for d in res.json()["error"]["details"]}


# --- Đăng nhập ----------------------------------------------------------------


@pytest.mark.db
def test_login_success_and_me(client):
    client.post(REGISTER, json=VALID)

    res = client.post(LOGIN, json={"email": "AN.NGUYEN@example.com", "password": "matkhau123"})
    assert res.status_code == 200
    token = res.json()["access_token"]

    me = client.get(ME, headers=_auth(token))
    assert me.status_code == 200
    assert me.json()["email"] == "an.nguyen@example.com"


@pytest.mark.db
@pytest.mark.parametrize(
    "creds",
    [
        {"email": "an.nguyen@example.com", "password": "saimatkhau1"},
        {"email": "khongtontai@example.com", "password": "matkhau123"},
    ],
    ids=["wrong-password", "unknown-email"],
)
def test_login_failures_look_the_same(client, creds):
    """Sai mật khẩu và email không tồn tại trả cùng một lỗi (không lộ email đã đăng ký)."""
    client.post(REGISTER, json=VALID)

    res = client.post(LOGIN, json=creds)

    assert res.status_code == 401
    assert res.json()["error"] == {
        "code": "invalid_credentials",
        "message": "Email hoặc mật khẩu không đúng",
        "details": None,
    }


@pytest.mark.db
def test_login_disabled_account(client, db_session):
    uid = client.post(REGISTER, json=VALID).json()["user"]["id"]
    db_session.get(User, uid).is_active = False
    db_session.flush()

    res = client.post(LOGIN, json={"email": VALID["email"], "password": VALID["password"]})

    assert res.status_code == 403
    assert res.json()["error"]["code"] == "account_disabled"


# --- Token & /me --------------------------------------------------------------


@pytest.mark.db
@pytest.mark.parametrize(
    ("headers", "code"),
    [
        ({}, "unauthorized"),
        ({"Authorization": "Bearer abc.def.ghi"}, "invalid_token"),
        ({"Authorization": "Basic dXNlcjpwYXNz"}, "unauthorized"),
    ],
    ids=["no-token", "garbage-token", "wrong-scheme"],
)
def test_me_rejects_bad_tokens(client, headers, code):
    res = client.get(ME, headers=headers)
    assert res.status_code == 401
    assert res.json()["error"]["code"] == code


@pytest.mark.db
def test_me_rejects_expired_token(client):
    uid = client.post(REGISTER, json=VALID).json()["user"]["id"]
    token = create_access_token(uid, "user", expires_minutes=-1)

    res = client.get(ME, headers=_auth(token))

    assert res.status_code == 401
    assert res.json()["error"]["code"] == "token_expired"


@pytest.mark.db
def test_me_rejects_token_signed_with_other_secret(client):
    uid = client.post(REGISTER, json=VALID).json()["user"]["id"]
    forged = jwt.encode(
        {"sub": str(uid), "role": "admin", "exp": datetime.now(timezone.utc) + timedelta(hours=1)},
        "attacker-secret",
        algorithm=JWT_ALGORITHM,
    )
    assert client.get(ME, headers=_auth(forged)).json()["error"]["code"] == "invalid_token"


@pytest.mark.db
def test_me_rejects_token_of_deleted_user(client):
    token = create_access_token(999_999, "user")
    assert client.get(ME, headers=_auth(token)).json()["error"]["code"] == "invalid_token"


@pytest.mark.db
def test_disabling_account_revokes_existing_token(client, db_session):
    """Khoá tài khoản có hiệu lực ngay, không chờ token hết hạn."""
    body = client.post(REGISTER, json=VALID).json()
    db_session.get(User, body["user"]["id"]).is_active = False
    db_session.flush()

    res = client.get(ME, headers=_auth(body["access_token"]))

    assert res.status_code == 403
    assert res.json()["error"]["code"] == "account_disabled"


# --- require_admin / get_optional_user ----------------------------------------

guarded = FastAPI()
register_error_handlers(guarded)


@guarded.get("/admin-only")
def _admin_only(admin: User = Depends(require_admin)):
    return {"id": admin.id}


@guarded.get("/public")
def _public(user: User | None = Depends(get_optional_user)):
    return {"user_id": user.id if user else None}


@pytest.fixture
def guarded_client(db_session):
    guarded.dependency_overrides[get_db] = lambda: db_session
    yield TestClient(guarded)
    guarded.dependency_overrides.clear()


@pytest.mark.db
def test_require_admin_blocks_normal_user(client, guarded_client):
    token = client.post(REGISTER, json=VALID).json()["access_token"]

    res = guarded_client.get("/admin-only", headers=_auth(token))

    assert res.status_code == 403
    assert res.json()["error"]["code"] == "forbidden"


@pytest.mark.db
def test_require_admin_blocks_anonymous(guarded_client):
    assert guarded_client.get("/admin-only").status_code == 401


@pytest.mark.db
def test_require_admin_allows_admin(db_session, guarded_client):
    admin, _ = create_admin(db_session, "admin@example.com", "Admin12345", "Admin")
    token = create_access_token(admin.id, "admin")

    res = guarded_client.get("/admin-only", headers=_auth(token))

    assert res.status_code == 200
    assert res.json() == {"id": admin.id}


@pytest.mark.db
def test_role_is_read_from_db_not_token(client, guarded_client):
    """Token tự ghi role=admin nhưng user thật là `user` → vẫn bị chặn."""
    uid = client.post(REGISTER, json=VALID).json()["user"]["id"]
    token = create_access_token(uid, "admin")

    assert guarded_client.get("/admin-only", headers=_auth(token)).status_code == 403


@pytest.mark.db
def test_optional_user(client, guarded_client):
    body = client.post(REGISTER, json=VALID).json()

    assert guarded_client.get("/public").json() == {"user_id": None}
    assert guarded_client.get("/public", headers=_auth(body["access_token"])).json() == {
        "user_id": body["user"]["id"]
    }
    assert guarded_client.get("/public", headers=_auth("rac")).status_code == 401


# --- Lệnh create_admin --------------------------------------------------------


@pytest.mark.db
def test_create_admin_new_user(db_session):
    user, created = create_admin(db_session, "Boss@Example.com", "Admin12345", "Boss")

    assert created is True
    assert user.email == "boss@example.com"
    assert user.role == UserRole.ADMIN
    assert verify_password("Admin12345", user.password_hash)
    assert list_entity_history(db_session, "user", user.id)[-1].action == "user.create_admin"


@pytest.mark.db
def test_create_admin_promotes_existing_user_keeps_password(client, db_session):
    uid = client.post(REGISTER, json=VALID).json()["user"]["id"]

    user, created = create_admin(db_session, VALID["email"], "KhacHoanToan9", "X")

    assert created is False
    assert user.id == uid
    assert user.role == UserRole.ADMIN
    assert verify_password(VALID["password"], user.password_hash)
    history = list_entity_history(db_session, "user", uid)
    assert history[-1].action == "user.promote_admin"
    assert history[-1].before == {"role": "user"}


def test_create_admin_rejects_weak_password():
    with pytest.raises(ValidationError):
        create_admin(None, "boss@example.com", "yeu", "Boss")
