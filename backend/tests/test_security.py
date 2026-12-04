"""F03 – kiểm tra bảo mật: chống dò mật khẩu, header bảo mật, giới hạn kích thước request,
không lộ token/thông tin nội bộ."""

import logging

import pytest

from app.core.ratelimit import RateLimiter

REGISTER = "/api/v1/auth/register"
LOGIN = "/api/v1/auth/login"
ME = "/api/v1/auth/me"
USER = {"email": "f03@example.com", "password": "matkhau123", "full_name": "Kiểm thử F03"}


def _login(client, password: str, email: str = USER["email"]):
    return client.post(LOGIN, json={"email": email, "password": password})


# --- Chống dò mật khẩu ----------------------------------------------------------------


@pytest.mark.db
def test_login_locked_after_too_many_failures(client):
    client.post(REGISTER, json=USER)
    for _ in range(5):
        assert _login(client, "saimatkhau1").status_code == 401

    # Lần 6: khoá tạm – kể cả nhập đúng mật khẩu
    res = _login(client, USER["password"])
    assert res.status_code == 429
    body = res.json()["error"]
    assert body["code"] == "too_many_login_attempts"
    assert 0 < body["details"]["retry_after"] <= 15 * 60


@pytest.mark.db
def test_lockout_is_per_email(client):
    client.post(REGISTER, json=USER)
    client.post(REGISTER, json={**USER, "email": "khac@example.com"})
    for _ in range(5):
        _login(client, "saimatkhau1")

    # Email khác từ cùng IP không bị ảnh hưởng
    assert _login(client, USER["password"], "khac@example.com").status_code == 200
    # Không phân biệt hoa/thường
    assert _login(client, USER["password"], "F03@Example.com").status_code == 429


@pytest.mark.db
def test_successful_login_resets_failures(client):
    client.post(REGISTER, json=USER)
    for _ in range(4):
        _login(client, "saimatkhau1")
    assert _login(client, USER["password"]).status_code == 200
    for _ in range(4):
        assert _login(client, "saimatkhau1").status_code == 401  # đếm lại từ đầu


@pytest.mark.db
def test_unknown_email_also_limited(client):
    """Email không tồn tại cũng bị khoá như email có thật → không dùng 429 để dò email."""
    for _ in range(5):
        assert _login(client, "matkhau123", "khongco@example.com").status_code == 401
    assert _login(client, "matkhau123", "khongco@example.com").status_code == 429


def test_rate_limiter_blocked_record_clear():
    now = [0.0]
    rl = RateLimiter(limit=2, window_seconds=60, clock=lambda: now[0])
    assert rl.blocked("k") is None
    rl.record("k")
    rl.record("k")
    assert rl.blocked("k") == 60.0
    assert rl.blocked("k") == 60.0  # hỏi không ghi thêm lượt
    now[0] = 61
    assert rl.blocked("k") is None  # hết cửa sổ
    rl.record("k")
    rl.record("k")
    rl.clear("k")
    assert rl.blocked("k") is None


# --- Header bảo mật ---------------------------------------------------------------------


def test_security_headers_on_api(client):
    res = client.get("/health")
    assert res.headers["X-Content-Type-Options"] == "nosniff"
    assert res.headers["X-Frame-Options"] == "DENY"
    assert res.headers["Referrer-Policy"] == "no-referrer"
    assert "frame-ancestors 'none'" in res.headers["Content-Security-Policy"]
    assert "Strict-Transport-Security" not in res.headers  # chỉ bật ở production


def test_docs_page_not_blocked_by_csp(client):
    res = client.get("/docs")
    assert res.status_code == 200
    assert "Content-Security-Policy" not in res.headers
    assert res.headers["X-Frame-Options"] == "DENY"


@pytest.mark.db
def test_private_responses_not_cached(client):
    token = client.post(REGISTER, json=USER).json()["access_token"]
    res = client.get(ME, headers={"Authorization": f"Bearer {token}"})
    assert res.headers["Cache-Control"] == "no-store"
    # Response công khai không bị ép no-store
    assert "Cache-Control" not in client.get("/health").headers


def test_cors_headers_kept_on_rejected_request(client):
    res = client.post(
        LOGIN, content=b"x", headers={"Content-Length": str(50 * 1024 * 1024),
                                      "Origin": "http://localhost:3000"},
    )
    assert res.status_code == 413
    assert res.json()["error"]["code"] == "payload_too_large"
    assert res.headers["access-control-allow-origin"] == "http://localhost:3000"


def test_invalid_content_length(client):
    res = client.post(LOGIN, content=b"{}", headers={"Content-Length": "abc"})
    assert res.status_code == 400


# --- Không lộ thông tin -------------------------------------------------------------------


@pytest.mark.db
def test_token_and_password_not_in_logs(client, caplog):
    caplog.set_level(logging.DEBUG)
    token = client.post(REGISTER, json=USER).json()["access_token"]
    _login(client, "saimatkhau1")
    client.get(ME, headers={"Authorization": f"Bearer {token}"})
    text = caplog.text
    assert token not in text
    assert USER["password"] not in text and "saimatkhau1" not in text


@pytest.mark.db
def test_user_out_has_no_password_hash(client):
    user = client.post(REGISTER, json=USER).json()["user"]
    assert not any("password" in k for k in user)
