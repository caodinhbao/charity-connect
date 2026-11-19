import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from pydantic import BaseModel, Field

from app.core.errors import (
    ConflictError,
    ForbiddenError,
    NotFoundError,
    register_error_handlers,
)
from app.main import app as real_app

app = FastAPI()
register_error_handlers(app)


class Body(BaseModel):
    amount: int = Field(ge=10_000)
    message: str = Field(max_length=5)


@app.get("/not-found")
def _not_found():
    raise NotFoundError("Không tìm thấy chiến dịch")


@app.get("/conflict")
def _conflict():
    raise ConflictError(
        "Hồ sơ đã có chiến dịch đang mở",
        code="campaign_already_open",
        details={"campaign_id": 7},
    )


@app.get("/forbidden-default")
def _forbidden():
    raise ForbiddenError()


@app.get("/http-exception")
def _http_exception():
    raise HTTPException(status_code=401, detail="Token hết hạn")


@app.post("/validate")
def _validate(body: Body):
    return body


@app.get("/boom")
def _boom():
    raise RuntimeError("password=secret123 leaked?")


client = TestClient(app, raise_server_exceptions=False)


def test_app_error_uses_standard_format():
    res = client.get("/not-found")
    assert res.status_code == 404
    assert res.json() == {
        "error": {"code": "not_found", "message": "Không tìm thấy chiến dịch", "details": None}
    }


def test_app_error_custom_code_and_details():
    res = client.get("/conflict")
    assert res.status_code == 409
    assert res.json()["error"] == {
        "code": "campaign_already_open",
        "message": "Hồ sơ đã có chiến dịch đang mở",
        "details": {"campaign_id": 7},
    }


def test_app_error_default_message():
    res = client.get("/forbidden-default")
    assert res.status_code == 403
    assert res.json()["error"]["code"] == "forbidden"
    assert res.json()["error"]["message"]


def test_http_exception_is_wrapped():
    res = client.get("/http-exception")
    assert res.status_code == 401
    assert res.json()["error"]["code"] == "unauthorized"
    assert res.json()["error"]["message"] == "Token hết hạn"


def test_unknown_route_is_wrapped():
    res = client.get("/khong-ton-tai")
    assert res.status_code == 404
    assert res.json()["error"]["code"] == "not_found"


def test_validation_error_lists_fields():
    res = client.post("/validate", json={"amount": 5_000, "message": "quá dài"})
    assert res.status_code == 422
    err = res.json()["error"]
    assert err["code"] == "validation_error"
    fields = {d["field"] for d in err["details"]}
    assert fields == {"amount", "message"}
    assert all(d["location"] == "body" for d in err["details"])


def test_unhandled_error_hides_internal_details():
    res = client.get("/boom")
    assert res.status_code == 500
    assert res.json()["error"]["code"] == "internal_error"
    assert "secret123" not in res.text


@pytest.mark.parametrize("path", ["/khong-ton-tai"])
def test_real_app_registers_handlers(path):
    res = TestClient(real_app).get(path)
    assert res.json()["error"]["code"] == "not_found"
