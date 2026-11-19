import pytest
from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError, IntegrityError

from app.models import Base
from tests.conftest import alembic_config

pytestmark = pytest.mark.db


def _insert_user(conn, email: str, role: str = "user") -> int:
    return conn.execute(
        text(
            "INSERT INTO users (email, password_hash, full_name, role) "
            "VALUES (:email, 'x', 'Test', :role) RETURNING id"
        ),
        {"email": email, "role": role},
    ).scalar_one()


def test_models_match_migrations(migrated_engine):
    """Model SQLAlchemy và migration không lệch nhau (quên tạo migration sẽ fail)."""
    with migrated_engine.connect() as conn:
        diff = compare_metadata(MigrationContext.configure(conn), Base.metadata)
    assert diff == []


def test_pgvector_extension_enabled(migrated_engine):
    with migrated_engine.connect() as conn:
        found = conn.execute(
            text("SELECT 1 FROM pg_extension WHERE extname = 'vector'")
        ).scalar()
    assert found == 1


def test_user_defaults(migrated_engine):
    with migrated_engine.begin() as conn:
        uid = _insert_user(conn, "defaults@example.com")
        row = conn.execute(
            text("SELECT role, is_active, created_at FROM users WHERE id = :id"),
            {"id": uid},
        ).one()
    assert row.role == "user"
    assert row.is_active is True
    assert row.created_at is not None


def test_user_email_unique_case_insensitive(migrated_engine):
    with migrated_engine.begin() as conn:
        _insert_user(conn, "Dup@Example.com")
    with pytest.raises(IntegrityError), migrated_engine.begin() as conn:
        _insert_user(conn, "dup@example.com")


def test_user_role_rejects_unknown_value(migrated_engine):
    with pytest.raises(DBAPIError), migrated_engine.begin() as conn:
        _insert_user(conn, "hacker@example.com", role="superadmin")


@pytest.fixture
def audit_id(migrated_engine) -> int:
    with migrated_engine.begin() as conn:
        actor = _insert_user(conn, f"admin{id(conn)}@example.com", role="admin")
        return conn.execute(
            text(
                "INSERT INTO audit_logs (actor_id, action, entity_type, entity_id, after) "
                "VALUES (:actor, 'campaign.publish', 'campaign', '1', "
                "'{\"status\": \"published\"}') RETURNING id"
            ),
            {"actor": actor},
        ).scalar_one()


@pytest.mark.parametrize(
    "sql",
    [
        "UPDATE audit_logs SET action = 'tampered' WHERE id = :id",
        "DELETE FROM audit_logs WHERE id = :id",
        "TRUNCATE audit_logs",
    ],
    ids=["update", "delete", "truncate"],
)
def test_audit_logs_are_append_only(migrated_engine, audit_id, sql):
    with pytest.raises(DBAPIError, match="chỉ thêm"), migrated_engine.begin() as conn:
        conn.execute(text(sql), {"id": audit_id})

    with migrated_engine.connect() as conn:
        action = conn.execute(
            text("SELECT action FROM audit_logs WHERE id = :id"), {"id": audit_id}
        ).scalar_one()
    assert action == "campaign.publish"


def test_audit_log_actor_cannot_be_deleted(migrated_engine, audit_id):
    """Không xoá được user đã có audit log (giữ dấu vết ai đã làm gì)."""
    with pytest.raises(IntegrityError), migrated_engine.begin() as conn:
        conn.execute(
            text(
                "DELETE FROM users WHERE id = "
                "(SELECT actor_id FROM audit_logs WHERE id = :id)"
            ),
            {"id": audit_id},
        )


def test_downgrade_then_upgrade(test_db_url, migrated_engine):
    """Migration đảo ngược được hoàn toàn. Chạy cuối vì xoá dữ liệu test."""
    migrated_engine.dispose()
    cfg = alembic_config(test_db_url)
    command.downgrade(cfg, "base")
    with migrated_engine.connect() as conn:
        tables = conn.execute(
            text(
                "SELECT table_name FROM information_schema.tables "
                "WHERE table_schema = 'public' AND table_name <> 'alembic_version'"
            )
        ).scalars().all()
        enum_left = conn.execute(
            text("SELECT 1 FROM pg_type WHERE typname = 'user_role'")
        ).scalar()
    assert tables == []
    assert enum_left is None

    command.upgrade(cfg, "head")
