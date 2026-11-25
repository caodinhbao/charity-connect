"""Kết nối PostgreSQL bằng SQLAlchemy 2.x."""

from collections.abc import Generator

from sqlalchemy import create_engine, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import get_settings

engine = create_engine(
    get_settings().database_url,
    pool_pre_ping=True,
    connect_args={"connect_timeout": 3},
)

SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


class Base(DeclarativeBase):
    """Lớp cơ sở cho mọi model. Alembic dùng `Base.metadata` để sinh migration."""


def get_db() -> Generator[Session, None, None]:
    """Dependency FastAPI: mỗi request một session, tự đóng khi xong."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def check_db() -> bool:
    """Trả về True nếu chạy được `SELECT 1` trên database."""
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        return True
    except Exception:
        return False
