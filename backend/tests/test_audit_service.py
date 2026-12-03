from datetime import datetime, timezone
from decimal import Decimal
from enum import Enum

import pytest
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from starlette.requests import Request

from app.core.config import get_settings
from app.modules.audit.models import AuditLog
from app.modules.audit.service import client_ip, list_entity_history, record_audit
from app.modules.auth.models import User, UserRole


def _request(headers: dict[str, str] | None = None, client=("10.0.0.5", 1234)) -> Request:
    raw = [(k.lower().encode(), v.encode()) for k, v in (headers or {}).items()]
    return Request({"type": "http", "headers": raw, "client": client})


def test_client_ip_from_socket():
    assert client_ip(_request()) == "10.0.0.5"


def test_client_ip_ignores_forwarded_for_without_proxy(monkeypatch):
    """Mặc định không tin header do client tự gửi (chống giả IP để vượt giới hạn lượt)."""
    monkeypatch.setattr(get_settings(), "trusted_proxy_hops", 0)
    req = _request({"X-Forwarded-For": "1.2.3.4"})
    assert client_ip(req) == "10.0.0.5"


@pytest.mark.parametrize(("header", "hops", "expected"), [
    ("203.0.113.7", 1, "203.0.113.7"),                    # proxy ghi IP client
    ("1.2.3.4, 203.0.113.7", 1, "203.0.113.7"),           # client tự thêm 1.2.3.4 → bỏ qua
    ("1.2.3.4, 203.0.113.7, 10.0.0.1", 2, "203.0.113.7"),  # 2 lớp proxy
    ("203.0.113.7", 3, "203.0.113.7"),                    # ít phần tử hơn số proxy
])
def test_client_ip_behind_trusted_proxy(monkeypatch, header, hops, expected):
    monkeypatch.setattr(get_settings(), "trusted_proxy_hops", hops)
    assert client_ip(_request({"X-Forwarded-For": header})) == expected


def test_client_ip_without_client():
    assert client_ip(_request(client=None)) is None


# --- record_audit trên DB thật -----------------------------------------------



@pytest.fixture
def admin(db_session) -> User:
    user = User(
        email="admin@example.com", password_hash="x", full_name="Admin", role=UserRole.ADMIN
    )
    db_session.add(user)
    db_session.flush()
    return user


class Status(str, Enum):
    DRAFT = "draft"
    PUBLISHED = "published"


@pytest.mark.db
def test_record_audit_saves_all_fields(db_session, admin):
    log = record_audit(
        db_session,
        actor_id=admin.id,
        action="campaign.publish",
        entity_type="campaign",
        entity_id=42,
        before={"status": Status.DRAFT},
        after={"status": Status.PUBLISHED},
        ip_address="203.0.113.7",
    )

    saved = db_session.get(AuditLog, log.id)
    assert saved.actor_id == admin.id
    assert saved.entity_id == "42"
    assert saved.before == {"status": "draft"}
    assert saved.after == {"status": "published"}
    assert saved.ip_address == "203.0.113.7"
    assert saved.created_at is not None


@pytest.mark.db
def test_record_audit_system_actor(db_session):
    log = record_audit(
        db_session,
        actor_id=None,
        action="donation.confirm",
        entity_type="payment_transaction",
        entity_id="tx-1",
    )
    assert log.id is not None
    assert log.actor_id is None


@pytest.mark.db
def test_record_audit_encodes_json_types(db_session, admin):
    when = datetime(2026, 11, 19, 8, 0, tzinfo=timezone.utc)
    log = record_audit(
        db_session,
        actor_id=admin.id,
        action="campaign.update",
        entity_type="campaign",
        entity_id=1,
        after={"end_date": when, "ratio": Decimal("1.5"), "tags": ["a", "b"]},
    )
    db_session.expire(log)
    assert log.after == {"end_date": "2026-11-19T08:00:00+00:00", "ratio": 1.5, "tags": ["a", "b"]}


@pytest.mark.db
def test_record_audit_redacts_sensitive_fields(db_session, admin):
    log = record_audit(
        db_session,
        actor_id=admin.id,
        action="user.update",
        entity_type="user",
        entity_id=admin.id,
        before={"password_hash": "$2b$abc", "profile": {"Token": "t"}},
        after={"full_name": "New", "items": [{"password": "p"}]},
    )
    db_session.expire(log)
    assert log.before == {"password_hash": "***", "profile": {"Token": "***"}}
    assert log.after == {"full_name": "New", "items": [{"password": "***"}]}


@pytest.mark.db
def test_record_audit_unknown_actor_fails_fast(db_session):
    with pytest.raises(IntegrityError):
        record_audit(
            db_session, actor_id=999_999, action="x.y", entity_type="x", entity_id=1
        )


@pytest.mark.db
def test_audit_rolls_back_with_business_change(db_session, admin):
    """Thay đổi nghiệp vụ và audit log cùng lưu hoặc cùng huỷ."""
    before_count = db_session.scalar(select(func.count()).select_from(AuditLog))

    nested = db_session.begin_nested()
    admin.full_name = "Changed"
    record_audit(
        db_session, actor_id=admin.id, action="user.update", entity_type="user", entity_id=admin.id
    )
    nested.rollback()

    assert db_session.scalar(select(func.count()).select_from(AuditLog)) == before_count
    db_session.refresh(admin)
    assert admin.full_name == "Admin"


@pytest.mark.db
def test_list_entity_history_in_order(db_session, admin):
    for action in ["campaign.create", "campaign.publish", "campaign.close"]:
        record_audit(
            db_session, actor_id=admin.id, action=action, entity_type="campaign", entity_id=5
        )
    record_audit(
        db_session, actor_id=admin.id, action="campaign.create", entity_type="campaign", entity_id=6
    )

    history = list_entity_history(db_session, "campaign", 5)

    assert [h.action for h in history] == ["campaign.create", "campaign.publish", "campaign.close"]
