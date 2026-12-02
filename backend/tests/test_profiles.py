from pathlib import Path

import pytest

from app.core.config import get_settings
from app.core.errors import BadRequestError, ConflictError, NotFoundError
from app.core.uploads import detect_type, file_path
from app.modules.audit.service import list_entity_history
from app.modules.profiles import service
from app.modules.profiles.models import BeneficiaryProfile, ProfileStatus
from app.scripts.create_admin import create_admin

BASE = "/api/v1/profiles"

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 100
JPG = b"\xff\xd8\xff\xe0" + b"\x00" * 100
PDF = b"%PDF-1.7\n" + b"x" * 100

FULL = {
    "full_name": "Trần Thị B",
    "phone": "0901234567",
    "address": "12 Lê Lợi, Huế",
    "situation": "Gia đình có người bệnh nặng",
    "support_needs": "Chi phí điều trị",
}


@pytest.fixture(autouse=True)
def upload_dir(tmp_path, monkeypatch):
    monkeypatch.setattr(get_settings(), "upload_dir", str(tmp_path))
    return tmp_path


def _register(client, email: str) -> dict[str, str]:
    body = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "matkhau123", "full_name": "Người dùng"},
    ).json()
    return {"Authorization": f"Bearer {body['access_token']}"}


@pytest.fixture
def owner(client):
    return _register(client, "owner@example.com")


@pytest.fixture
def stranger(client):
    return _register(client, "stranger@example.com")


@pytest.fixture
def admin(client, db_session):
    create_admin(db_session, "admin@example.com", "Admin12345", "Admin")
    token = client.post(
        "/api/v1/auth/login", json={"email": "admin@example.com", "password": "Admin12345"}
    ).json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def _create(client, headers, data=None) -> dict:
    res = client.post(BASE, json=data if data is not None else FULL, headers=headers)
    assert res.status_code == 201, res.text
    return res.json()


def _upload(client, headers, pid, content=PNG, name="minh-chung.png", ctype="image/png"):
    return client.post(
        f"{BASE}/{pid}/documents", files={"file": (name, content, ctype)}, headers=headers
    )


def _ready_profile(client, headers) -> dict:
    p = _create(client, headers)
    assert _upload(client, headers, p["id"]).status_code == 201
    return p


# --- Kiểm tra loại file (không cần DB) ----------------------------------------


@pytest.mark.parametrize(
    ("data", "expected"),
    [
        (PNG, "image/png"),
        (JPG, "image/jpeg"),
        (PDF, "application/pdf"),
        (b"MZ\x90\x00", None),  # file .exe
        (b"<html><script>", None),
        (b"GIF89a", None),
    ],
)
def test_detect_type_by_content(data, expected):
    assert detect_type(data) == expected


def test_file_path_blocks_traversal():
    with pytest.raises(BadRequestError):
        file_path("../../etc/passwd")


# --- Tạo / xem / sửa ----------------------------------------------------------


@pytest.mark.db
def test_create_draft_allows_missing_fields(client, owner, db_session):
    p = _create(client, owner, {"full_name": "  Trần Thị B ", "address": "   "})

    assert p["status"] == "draft"
    assert p["full_name"] == "Trần Thị B"
    assert p["address"] is None
    assert p["documents"] == []

    history = list_entity_history(db_session, "profile", p["id"])
    assert history[0].action == "profile.create"
    assert history[0].after == {"status": "draft", "fields": ["full_name"]}


@pytest.mark.db
def test_create_requires_login(client):
    assert client.post(BASE, json=FULL).status_code == 401


@pytest.mark.db
def test_create_rejects_invalid_phone(client, owner):
    res = client.post(BASE, json={"phone": "goi-cho-toi"}, headers=owner)
    assert res.status_code == 422
    assert res.json()["error"]["details"][0]["field"] == "phone"


@pytest.mark.db
def test_list_only_my_profiles(client, owner, stranger):
    mine = _create(client, owner)
    _create(client, stranger)

    res = client.get(BASE, headers=owner)

    assert res.status_code == 200
    assert [p["id"] for p in res.json()["items"]] == [mine["id"]]
    assert res.json()["total"] == 1


@pytest.mark.db
def test_view_permissions(client, owner, stranger, admin):
    pid = _create(client, owner)["id"]

    assert client.get(f"{BASE}/{pid}", headers=owner).status_code == 200
    assert client.get(f"{BASE}/{pid}", headers=admin).status_code == 200
    # Người khác: 404 như hồ sơ không tồn tại
    res = client.get(f"{BASE}/{pid}", headers=stranger)
    assert res.status_code == 404
    assert client.get(f"{BASE}/999999", headers=stranger).json() == res.json()
    assert client.get(f"{BASE}/{pid}").status_code == 401


@pytest.mark.db
def test_update_only_changed_fields_and_audit_has_no_private_data(client, owner, db_session):
    pid = _create(client, owner)["id"]

    res = client.patch(f"{BASE}/{pid}", json={"phone": "0911222333", "address": FULL["address"]},
                       headers=owner)

    assert res.status_code == 200
    assert res.json()["phone"] == "0911222333"
    assert res.json()["situation"] == FULL["situation"]  # trường không gửi giữ nguyên
    last = list_entity_history(db_session, "profile", pid)[-1]
    assert last.action == "profile.update"
    assert last.after == {"fields": ["phone"]}
    assert "0911222333" not in str(last.before) + str(last.after)


@pytest.mark.db
def test_update_permissions(client, owner, stranger, admin):
    pid = _create(client, owner)["id"]

    assert client.patch(f"{BASE}/{pid}", json={"phone": "0900000000"},
                        headers=stranger).status_code == 404
    res = client.patch(f"{BASE}/{pid}", json={"phone": "0900000000"}, headers=admin)
    assert res.status_code == 403


@pytest.mark.db
def test_client_cannot_set_status(client, owner):
    p = _create(client, owner, {**FULL, "status": "approved", "owner_id": 999})
    assert p["status"] == "draft"


# --- Gửi hồ sơ ----------------------------------------------------------------


@pytest.mark.db
def test_submit_incomplete_lists_missing(client, owner):
    pid = _create(client, owner, {"full_name": "B"})["id"]

    res = client.post(f"{BASE}/{pid}/submit", headers=owner)

    assert res.status_code == 400
    err = res.json()["error"]
    assert err["code"] == "profile_incomplete"
    assert err["details"]["missing"] == [
        "phone", "address", "situation", "support_needs", "documents"
    ]


@pytest.mark.db
def test_submit_then_locked(client, owner, db_session):
    p = _ready_profile(client, owner)
    pid, doc_id = p["id"], client.get(f"{BASE}/{p['id']}", headers=owner).json()["documents"][0]["id"]

    res = client.post(f"{BASE}/{pid}/submit", headers=owner)
    assert res.status_code == 200
    assert res.json()["status"] == "submitted"
    assert res.json()["submitted_at"] is not None

    for call in (
        lambda: client.patch(f"{BASE}/{pid}", json={"phone": "0900000000"}, headers=owner),
        lambda: client.post(f"{BASE}/{pid}/submit", headers=owner),
        lambda: _upload(client, owner, pid),
        lambda: client.delete(f"{BASE}/{pid}/documents/{doc_id}", headers=owner),
    ):
        r = call()
        assert r.status_code == 409
        assert r.json()["error"]["code"] == "profile_not_editable"

    last = list_entity_history(db_session, "profile", pid)[-1]
    assert (last.action, last.before, last.after) == (
        "profile.submit", {"status": "draft"}, {"status": "submitted"}
    )


@pytest.mark.db
def test_resubmit_after_need_more_info_clears_note(client, owner, db_session):
    pid = _ready_profile(client, owner)["id"]
    client.post(f"{BASE}/{pid}/submit", headers=owner)
    # Giả lập Admin yêu cầu bổ sung (C03 sẽ làm qua API xác minh)
    profile = db_session.get(BeneficiaryProfile, pid)
    profile.status, profile.review_note = ProfileStatus.NEED_MORE_INFO, "Thiếu giấy xác nhận"
    db_session.flush()

    assert client.get(f"{BASE}/{pid}", headers=owner).json()["review_note"] == "Thiếu giấy xác nhận"
    assert client.patch(f"{BASE}/{pid}", json={"support_needs": "Thêm"},
                        headers=owner).status_code == 200
    res = client.post(f"{BASE}/{pid}/submit", headers=owner)

    assert res.json()["status"] == "submitted"
    assert res.json()["review_note"] is None


# --- Upload minh chứng --------------------------------------------------------


@pytest.mark.db
def test_upload_stores_file_with_random_name(client, owner, upload_dir):
    pid = _create(client, owner)["id"]

    res = _upload(client, owner, pid, name="../../cccd.png")

    assert res.status_code == 201
    doc = res.json()
    assert doc["original_name"] == "cccd.png"
    assert doc["content_type"] == "image/png"
    assert doc["size_bytes"] == len(PNG)
    stored = list((upload_dir / "profiles").iterdir())
    assert len(stored) == 1
    assert stored[0].name != "cccd.png" and stored[0].suffix == ".png"
    assert stored[0].read_bytes() == PNG


@pytest.mark.db
def test_upload_type_detected_from_content_not_name(client, owner):
    pid = _create(client, owner)["id"]

    fake = _upload(client, owner, pid, content=b"MZ\x90\x00virus", name="anh.png")
    assert fake.status_code == 400
    assert fake.json()["error"]["code"] == "file_type_not_allowed"

    real = _upload(client, owner, pid, content=PDF, name="giay.txt", ctype="text/plain")
    assert real.status_code == 201
    assert real.json()["content_type"] == "application/pdf"


@pytest.mark.db
def test_upload_too_large_and_empty(client, owner, monkeypatch, upload_dir):
    monkeypatch.setattr(get_settings(), "max_upload_mb", 1)
    pid = _create(client, owner)["id"]

    big = _upload(client, owner, pid, content=PNG + b"\x00" * (1024 * 1024))
    assert big.status_code == 400
    assert big.json()["error"]["code"] == "file_too_large"

    empty = _upload(client, owner, pid, content=b"")
    assert empty.json()["error"]["code"] == "file_empty"
    assert not (upload_dir / "profiles").exists()  # file lỗi không được ghi ra đĩa


@pytest.mark.db
def test_upload_limit_per_profile(client, owner, monkeypatch):
    monkeypatch.setattr(service, "MAX_DOCUMENTS", 2)
    pid = _create(client, owner)["id"]
    for _ in range(2):
        assert _upload(client, owner, pid).status_code == 201

    res = _upload(client, owner, pid)

    assert res.status_code == 409
    assert res.json()["error"]["code"] == "too_many_documents"


@pytest.mark.db
def test_upload_only_by_owner(client, owner, stranger, admin):
    pid = _create(client, owner)["id"]
    assert _upload(client, stranger, pid).status_code == 404
    assert _upload(client, admin, pid).status_code == 403


# --- Tải / xoá minh chứng -----------------------------------------------------


@pytest.mark.db
def test_download_permissions_and_headers(client, owner, stranger, admin):
    pid = _create(client, owner)["id"]
    doc_id = _upload(client, owner, pid, content=PDF, name="giay to.pdf").json()["id"]
    url = f"{BASE}/{pid}/documents/{doc_id}"

    res = client.get(url, headers=owner)
    assert res.status_code == 200
    assert res.content == PDF
    assert res.headers["content-type"] == "application/pdf"
    assert res.headers["content-disposition"].startswith("attachment")
    assert res.headers["x-content-type-options"] == "nosniff"
    assert "no-store" in res.headers["cache-control"]

    assert client.get(url, headers=admin).status_code == 200
    assert client.get(url, headers=stranger).status_code == 404
    assert client.get(url).status_code == 401


@pytest.mark.db
def test_cannot_download_document_via_other_profile(client, owner):
    p1 = _create(client, owner)["id"]
    p2 = _create(client, owner)["id"]
    doc_id = _upload(client, owner, p1).json()["id"]

    assert client.get(f"{BASE}/{p2}/documents/{doc_id}", headers=owner).status_code == 404


@pytest.mark.db
def test_download_missing_file(client, owner, upload_dir):
    pid = _create(client, owner)["id"]
    doc_id = _upload(client, owner, pid).json()["id"]
    for f in (upload_dir / "profiles").iterdir():
        f.unlink()

    res = client.get(f"{BASE}/{pid}/documents/{doc_id}", headers=owner)

    assert res.status_code == 404
    assert res.json()["error"]["code"] == "file_missing"


@pytest.mark.db
def test_delete_document_removes_file(client, owner, stranger, upload_dir, db_session):
    pid = _create(client, owner)["id"]
    doc_id = _upload(client, owner, pid).json()["id"]
    url = f"{BASE}/{pid}/documents/{doc_id}"

    assert client.delete(url, headers=stranger).status_code == 404
    res = client.delete(url, headers=owner)

    assert res.status_code == 204
    assert list((upload_dir / "profiles").iterdir()) == []
    assert client.get(f"{BASE}/{pid}", headers=owner).json()["documents"] == []
    assert list_entity_history(db_session, "profile", pid)[-1].action == "profile.delete_document"


# --- Hàm cho module khác (C05) ------------------------------------------------


@pytest.mark.db
def test_get_approved_profile(client, owner, db_session):
    pid = _create(client, owner)["id"]

    with pytest.raises(ConflictError) as exc:
        service.get_approved_profile(db_session, pid)
    assert exc.value.code == "profile_not_approved"

    db_session.get(BeneficiaryProfile, pid).status = ProfileStatus.APPROVED
    assert service.get_approved_profile(db_session, pid).id == pid

    with pytest.raises(NotFoundError):
        service.get_approved_profile(db_session, 999_999)


def test_upload_dir_is_isolated_in_tests(upload_dir):
    assert Path(get_settings().upload_dir) == upload_dir
