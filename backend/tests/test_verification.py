import pytest

from app.core.config import get_settings
from app.modules.audit.service import list_entity_history
from app.modules.profiles import service as profiles_service
from app.scripts.create_admin import create_admin

PROFILES = "/api/v1/profiles"
BASE = "/api/v1/verification/profiles"
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 50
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


def _token(client, email, password):
    res = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


@pytest.fixture
def owner(client):
    client.post(
        "/api/v1/auth/register",
        json={"email": "owner@example.com", "password": "matkhau123", "full_name": "Chủ"},
    )
    return _token(client, "owner@example.com", "matkhau123")


@pytest.fixture
def admin(client, db_session):
    create_admin(db_session, "admin@example.com", "Admin12345", "Admin")
    return _token(client, "admin@example.com", "Admin12345")


def _submitted(client, owner, data=FULL) -> int:
    pid = client.post(PROFILES, json=data, headers=owner).json()["id"]
    client.post(f"{PROFILES}/{pid}/documents", files={"file": ("a.png", PNG, "image/png")},
                headers=owner)
    assert client.post(f"{PROFILES}/{pid}/submit", headers=owner).status_code == 200
    return pid


def _decide(client, admin, pid, decision, note=None):
    return client.post(f"{BASE}/{pid}/decision", json={"decision": decision, "note": note},
                       headers=admin)


# --- Quyền --------------------------------------------------------------------


@pytest.mark.db
def test_only_admin(client, owner):
    pid = _submitted(client, owner)

    for res in (
        client.get(BASE, headers=owner),
        client.get(f"{BASE}/{pid}", headers=owner),
        _decide(client, owner, pid, "approve"),
    ):
        assert res.status_code == 403
    assert client.get(BASE).status_code == 401


# --- Danh sách / chi tiết -----------------------------------------------------


@pytest.mark.db
def test_list_hides_drafts_filters_and_searches(client, owner, admin):
    client.post(PROFILES, json={"full_name": "Bản nháp"}, headers=owner)  # không hiện
    p1 = _submitted(client, owner, {**FULL, "full_name": "Nguyễn Văn An"})
    p2 = _submitted(client, owner, {**FULL, "full_name": "Lê Thị Bình"})
    _decide(client, admin, p2, "approve")

    ids = lambda **q: [i["id"] for i in client.get(BASE, params=q, headers=admin).json()["items"]]

    assert ids() == [p1, p2]  # gửi trước xử lý trước
    assert ids(status="submitted") == [p1]
    assert ids(status="approved") == [p2]
    assert ids(q="bình") == [p2]
    assert ids(q=str(p1)) == [p1]
    item = client.get(BASE, headers=admin).json()["items"][0]
    assert item["owner_id"] and item["submitted_at"]


@pytest.mark.db
def test_list_rejects_unknown_status(client, admin):
    assert client.get(BASE, params={"status": "xyz"}, headers=admin).status_code == 422


@pytest.mark.db
def test_detail_includes_documents_and_history(client, owner, admin):
    pid = _submitted(client, owner)
    _decide(client, admin, pid, "request_info", "Thiếu giấy xác nhận địa phương")

    body = client.get(f"{BASE}/{pid}", headers=admin).json()

    assert body["phone"] == FULL["phone"]
    assert len(body["documents"]) == 1
    [d] = body["decisions"]
    assert (d["decision"], d["from_status"], d["to_status"], d["note"]) == (
        "request_info", "submitted", "need_more_info", "Thiếu giấy xác nhận địa phương"
    )


@pytest.mark.db
def test_detail_of_draft_is_404(client, owner, admin):
    pid = client.post(PROFILES, json=FULL, headers=owner).json()["id"]
    assert client.get(f"{BASE}/{pid}", headers=admin).status_code == 404
    assert _decide(client, admin, pid, "approve").status_code == 404
    assert client.get(f"{BASE}/999999", headers=admin).status_code == 404


# --- Quyết định ---------------------------------------------------------------


@pytest.mark.db
@pytest.mark.parametrize(
    ("decision", "note", "status", "action"),
    [
        ("approve", None, "approved", "profile.approve"),
        ("reject", "Thông tin không xác thực được", "rejected", "profile.reject"),
        ("request_info", "Bổ sung giấy xác nhận", "need_more_info", "profile.request_info"),
    ],
)
def test_decision_updates_status_and_audit(
    client, owner, admin, db_session, decision, note, status, action
):
    pid = _submitted(client, owner)

    res = _decide(client, admin, pid, decision, note)

    assert res.status_code == 200
    assert res.json()["to_status"] == status
    # Chủ hồ sơ thấy trạng thái mới và lý do
    mine = client.get(f"{PROFILES}/{pid}", headers=owner).json()
    assert (mine["status"], mine["review_note"]) == (status, note)

    last = list_entity_history(db_session, "profile", pid)[-1]
    assert last.action == action
    assert last.before == {"status": "submitted"}
    assert last.after["status"] == status and last.after["note"] == note
    assert last.actor_id is not None


@pytest.mark.db
@pytest.mark.parametrize("decision", ["reject", "request_info"])
@pytest.mark.parametrize("note", [None, "   "])
def test_reject_and_request_info_require_note(client, owner, admin, decision, note):
    pid = _submitted(client, owner)

    res = _decide(client, admin, pid, decision, note)

    assert res.status_code == 422
    assert res.json()["error"]["code"] == "validation_error"
    assert res.json()["error"]["details"][0]["message"] == (
        "Phải ghi lý do khi từ chối hoặc yêu cầu bổ sung"
    )
    assert client.get(f"{PROFILES}/{pid}", headers=owner).json()["status"] == "submitted"


@pytest.mark.db
def test_invalid_decision_value(client, owner, admin):
    pid = _submitted(client, owner)
    assert _decide(client, admin, pid, "delete").status_code == 422


@pytest.mark.db
@pytest.mark.parametrize("first", ["approve", "reject", "request_info"])
def test_cannot_decide_twice(client, owner, admin, first):
    """UC03: hồ sơ đã đổi trạng thái → yêu cầu tải lại."""
    pid = _submitted(client, owner)
    _decide(client, admin, pid, first, "Lý do")

    res = _decide(client, admin, pid, "approve")

    assert res.status_code == 409
    assert res.json()["error"]["code"] == "profile_status_changed"


@pytest.mark.db
def test_full_cycle_request_info_then_approve(client, owner, admin, db_session):
    pid = _submitted(client, owner)
    _decide(client, admin, pid, "request_info", "Ảnh mờ, chụp lại")

    # Chủ hồ sơ bổ sung rồi gửi lại
    client.post(f"{PROFILES}/{pid}/documents", files={"file": ("b.png", PNG, "image/png")},
                headers=owner)
    assert client.post(f"{PROFILES}/{pid}/submit", headers=owner).json()["status"] == "submitted"
    assert _decide(client, admin, pid, "approve").status_code == 200

    history = client.get(f"{BASE}/{pid}", headers=admin).json()["decisions"]
    assert [d["decision"] for d in history] == ["request_info", "approve"]
    # C05 dùng được hồ sơ này
    assert profiles_service.get_approved_profile(db_session, pid).id == pid
    # Hồ sơ đã duyệt bị khoá với chủ hồ sơ
    res = client.patch(f"{PROFILES}/{pid}", json={"phone": "0900000000"}, headers=owner)
    assert res.json()["error"]["code"] == "profile_not_editable"
