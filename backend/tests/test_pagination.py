import pytest
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.core.errors import register_error_handlers
from app.core.pagination import PageParams, paginate
from app.modules.auth.models import User

# --- Kiểm tra tham số (không cần DB) -----------------------------------------

app = FastAPI()
register_error_handlers(app)


@app.get("/items")
def _items(params: PageParams = Depends()):
    return {"page": params.page, "page_size": params.page_size, "offset": params.offset}


client = TestClient(app)


def test_default_params():
    assert client.get("/items").json() == {"page": 1, "page_size": 20, "offset": 0}


def test_offset_is_computed():
    assert client.get("/items?page=3&page_size=10").json()["offset"] == 20


@pytest.mark.parametrize("query", ["page=0", "page_size=0", "page_size=101", "page=abc"])
def test_invalid_params_rejected(query):
    res = client.get(f"/items?{query}")
    assert res.status_code == 422
    assert res.json()["error"]["code"] == "validation_error"


# --- paginate() trên DB thật -------------------------------------------------


def _seed_users(db, n: int) -> None:
    db.add_all(
        User(email=f"user{i:02d}@example.com", password_hash="x", full_name=f"User {i}")
        for i in range(n)
    )
    db.flush()


@pytest.mark.db
def test_paginate_middle_page(db_session):
    _seed_users(db_session, 25)
    stmt = select(User).order_by(User.email)

    page = paginate(db_session, stmt, PageParams(page=2, page_size=10))

    assert page.total == 25
    assert page.total_pages == 3
    assert [u.email for u in page.items] == [f"user{i:02d}@example.com" for i in range(10, 20)]


@pytest.mark.db
def test_paginate_last_partial_page(db_session):
    _seed_users(db_session, 25)
    page = paginate(db_session, select(User).order_by(User.email), PageParams(page=3, page_size=10))
    assert len(page.items) == 5


@pytest.mark.db
def test_paginate_beyond_last_page_is_empty(db_session):
    _seed_users(db_session, 3)
    page = paginate(db_session, select(User).order_by(User.id), PageParams(page=5, page_size=10))
    assert page.items == []
    assert page.total == 3


@pytest.mark.db
def test_paginate_empty(db_session):
    page = paginate(db_session, select(User).order_by(User.id), PageParams(page=1, page_size=20))
    assert page.total == 0
    assert page.total_pages == 0
    assert page.items == []


@pytest.mark.db
def test_paginate_respects_filter(db_session):
    _seed_users(db_session, 12)
    stmt = select(User).where(User.email.like("user0%")).order_by(User.email)
    page = paginate(db_session, stmt, PageParams(page=1, page_size=20))
    assert page.total == 10


@pytest.mark.db
def test_paginate_multi_column_rows(db_session):
    _seed_users(db_session, 3)
    stmt = select(User.id, User.email).order_by(User.email)
    page = paginate(db_session, stmt, PageParams(page=1, page_size=2))
    assert page.total == 3
    assert page.items[0].email == "user00@example.com"
