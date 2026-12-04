"""Fixture cho test cần PostgreSQL thật.

Test dùng database riêng `<tên DB>_test` (hoặc TEST_DATABASE_URL), được xoá và tạo
lại mỗi lần chạy, nên không ảnh hưởng dữ liệu dev. Nếu không kết nối được Postgres,
các test đánh dấu `db` sẽ bị skip thay vì fail.
"""

import os
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine, make_url
from sqlalchemy.orm import Session

from app.core.config import get_settings

BACKEND_DIR = Path(__file__).resolve().parent.parent


def _test_db_url() -> str:
    explicit = os.getenv("TEST_DATABASE_URL")
    if explicit:
        return explicit
    url = make_url(get_settings().database_url)
    return url.set(database=f"{url.database}_test").render_as_string(hide_password=False)


def alembic_config(db_url: str) -> Config:
    cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND_DIR / "migrations"))
    cfg.set_main_option("sqlalchemy.url", db_url.replace("%", "%%"))
    return cfg


@pytest.fixture(scope="session")
def test_db_url() -> str:
    url = make_url(_test_db_url())
    admin = create_engine(
        url.set(database="postgres"),
        isolation_level="AUTOCOMMIT",
        connect_args={"connect_timeout": 3},
    )
    try:
        with admin.connect() as conn:
            conn.execute(text(f'DROP DATABASE IF EXISTS "{url.database}" WITH (FORCE)'))
            conn.execute(text(f'CREATE DATABASE "{url.database}"'))
    except Exception as exc:
        # Trên CI đặt REQUIRE_DB=1: thiếu DB phải fail, không được âm thầm skip
        if os.getenv("REQUIRE_DB") == "1":
            raise
        pytest.skip(f"Không kết nối được PostgreSQL: {exc.__class__.__name__}")
    finally:
        admin.dispose()
    return url.render_as_string(hide_password=False)


@pytest.fixture(scope="session")
def migrated_engine(test_db_url: str) -> Engine:
    """DB test đã chạy `alembic upgrade head`."""
    command.upgrade(alembic_config(test_db_url), "head")
    engine = create_engine(test_db_url)
    yield engine
    engine.dispose()


@pytest.fixture
def db_session(migrated_engine: Engine):
    """Session trong transaction riêng, tự rollback sau mỗi test (dữ liệu không dồn lại).

    `session.commit()` trong code được test chỉ commit SAVEPOINT, vẫn bị huỷ ở cuối.
    """
    connection = migrated_engine.connect()
    outer = connection.begin()
    session = Session(bind=connection, join_transaction_mode="create_savepoint")
    try:
        yield session
    finally:
        session.close()
        outer.rollback()
        connection.close()


@pytest.fixture
def client(db_session: Session):
    """TestClient dùng chung `db_session` với test → dữ liệu tạo qua API tự rollback."""
    from fastapi.testclient import TestClient

    from app.core.db import get_db
    from app.main import app
    from app.modules.auth.router import login_limiter

    login_limiter.reset()  # TestClient luôn cùng IP → không để lần đăng nhập sai dồn giữa các test
    app.dependency_overrides[get_db] = lambda: db_session
    try:
        yield TestClient(app)
    finally:
        app.dependency_overrides.pop(get_db, None)
