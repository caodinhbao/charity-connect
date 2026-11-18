from fastapi.testclient import TestClient

from app.core import db
from app.main import app

client = TestClient(app)


def test_health_ok_when_database_reachable(monkeypatch):
    monkeypatch.setattr(db, "check_db", lambda: True)

    res = client.get("/health")

    assert res.status_code == 200
    assert res.json() == {"status": "ok", "database": "ok"}


def test_health_503_when_database_down(monkeypatch):
    monkeypatch.setattr(db, "check_db", lambda: False)

    res = client.get("/health")

    assert res.status_code == 503
    assert res.json() == {"status": "degraded", "database": "unavailable"}


def test_cors_allows_frontend_origin():
    res = client.options(
        "/health",
        headers={
            "Origin": "http://localhost:3000",
            "Access-Control-Request-Method": "GET",
        },
    )

    assert res.headers.get("access-control-allow-origin") == "http://localhost:3000"
