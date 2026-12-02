"""D02 – Quyên góp hiện vật: cam kết → tiếp nhận → bàn giao (UC07, FR-INK)."""

from datetime import date

import pytest
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

from app.core.config import get_settings
from app.modules.audit.service import list_entity_history
from app.modules.auth.models import User
from app.modules.campaigns import service as campaigns_service
from app.modules.campaigns.models import Campaign, CampaignNeededItem, CampaignStatus
from app.modules.donations import in_kind_service
from app.modules.donations.models import InKindPledge
from app.modules.profiles.models import BeneficiaryProfile, ProfileStatus
from app.scripts.create_admin import create_admin

BASE = "/api/v1/in-kind"
TODAY = date(2027, 1, 10)
PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 100
PDF = b"%PDF-1.4 bien ban"


@pytest.fixture(autouse=True)
def frozen_today(monkeypatch):
    monkeypatch.setattr(campaigns_service, "today_vn", lambda: TODAY)
    monkeypatch.setattr(in_kind_service, "today_vn", lambda: TODAY)


@pytest.fixture(autouse=True)
def upload_dir(monkeypatch, tmp_path):
    monkeypatch.setattr(get_settings(), "upload_dir", str(tmp_path))
    return tmp_path


def _register(client, email, name="Nhà hảo tâm"):
    body = client.post("/api/v1/auth/register",
                       json={"email": email, "password": "matkhau123", "full_name": name}).json()
    return {"Authorization": f"Bearer {body['access_token']}"}


@pytest.fixture
def donor(client):
    return _register(client, "donor@example.com", "Lê Văn Tốt")


@pytest.fixture
def other(client):
    return _register(client, "other@example.com", "Người khác")


@pytest.fixture
def admin(client, db_session):
    create_admin(db_session, "admin@example.com", "Admin12345", "Admin")
    token = client.post("/api/v1/auth/login",
                        json={"email": "admin@example.com", "password": "Admin12345"}).json()
    return {"Authorization": f"Bearer {token['access_token']}"}


@pytest.fixture
def make_campaign(db_session, admin):
    admin_id = db_session.query(User.id).filter_by(email="admin@example.com").scalar()

    def make(status=CampaignStatus.PUBLISHED, start=date(2027, 1, 1), end=date(2027, 2, 1)):
        p = BeneficiaryProfile(owner_id=admin_id, status=ProfileStatus.APPROVED)
        db_session.add(p)
        db_session.flush()
        c = Campaign(profile_id=p.id, created_by=admin_id, title="Áo ấm cho em", description="Mô tả",
                     goal_amount=1_000_000, start_date=start, end_date=end, status=status,
                     needed_items=[CampaignNeededItem(name="Áo ấm", unit="cái", quantity=100),
                                   CampaignNeededItem(name="Gạo", unit="kg", quantity=50)])
        db_session.add(c)
        db_session.flush()
        return c.id, [i.id for i in c.needed_items]

    return make


@pytest.fixture
def campaign(make_campaign):
    return make_campaign()


def _pledge(client, headers, campaign, item=0, quantity=10, **kw):
    campaign_id, items = campaign
    return client.post(BASE, headers=headers, json={
        "campaign_id": campaign_id, "item_id": items[item], "quantity": quantity,
        "delivery_method": "drop_off", "expected_date": "2027-01-15", **kw,
    })


def _item_progress(client, campaign, item=0):
    c = client.get(f"/api/v1/campaigns/{campaign[0]}").json()
    i = c["needed_items"][item]
    return i["pledged_quantity"], i["received_quantity"], i["remaining_quantity"]


def _receive(client, admin, pid, qty=10):
    return client.post(f"{BASE}/{pid}/receive", headers=admin, json={"received_quantity": qty})


def _deliver(client, admin, pid, data=PNG, name="ban-giao.png", note="Đã trao tận tay"):
    return client.post(f"{BASE}/{pid}/deliver", headers=admin,
                       files={"file": (name, data, "application/octet-stream")},
                       data={"note": note})


# --- Cam kết --------------------------------------------------------------------


@pytest.mark.db
def test_pledge_creates_pledged_with_instructions(client, donor, campaign):
    r = _pledge(client, donor, campaign, quantity=10, note="  Áo size M  ")

    assert r.status_code == 201
    body = r.json()
    assert body["status"] == "pledged"
    assert body["quantity"] == 10 and body["received_quantity"] is None
    assert body["item_name"] == "Áo ấm" and body["item_unit"] == "cái"
    assert body["campaign_title"] == "Áo ấm cho em"
    assert body["note"] == "Áo size M"
    assert f"#{body['id']}" in body["instructions"] and "15/01/2027" in body["instructions"]
    assert "donor_id" not in body
    assert _item_progress(client, campaign) == (10, 0, 100)


@pytest.mark.db
def test_pledge_requires_login(client, campaign):
    assert _pledge(client, {}, campaign).status_code == 401


@pytest.mark.db
@pytest.mark.parametrize("quantity", [0, -1, 2.5, "5", 1_000_001])
def test_pledge_invalid_quantity(client, donor, campaign, quantity):
    """UC07-E1."""
    r = _pledge(client, donor, campaign, quantity=quantity)
    assert r.status_code == 422
    assert r.json()["error"]["details"][0]["field"] == "quantity"


@pytest.mark.db
def test_pledge_item_must_belong_to_campaign(client, donor, campaign, make_campaign):
    other_campaign = make_campaign()
    r = _pledge(client, donor, (campaign[0], other_campaign[1]))
    assert r.status_code == 400
    assert r.json()["error"]["code"] == "item_not_in_campaign"


@pytest.mark.db
@pytest.mark.parametrize("expected", ["2027-01-09", "2027-02-02"])
def test_pledge_expected_date_range(client, donor, campaign, expected):
    r = _pledge(client, donor, campaign, expected_date=expected)
    assert r.status_code == 400
    assert r.json()["error"]["code"] == "invalid_expected_date"


@pytest.mark.db
def test_pledge_boundary_dates_ok(client, donor, campaign):
    assert _pledge(client, donor, campaign, expected_date="2027-01-10").status_code == 201
    assert _pledge(client, donor, campaign, expected_date="2027-02-01").status_code == 201


@pytest.mark.db
@pytest.mark.parametrize(
    ("status", "start", "end", "code"),
    [
        (CampaignStatus.CLOSED, date(2027, 1, 1), date(2027, 2, 1), 409),
        (CampaignStatus.PUBLISHED, date(2026, 12, 1), date(2027, 1, 5), 409),  # hết hạn
        (CampaignStatus.PUBLISHED, date(2027, 1, 20), date(2027, 2, 1), 409),  # chưa bắt đầu
        (CampaignStatus.DRAFT, date(2027, 1, 1), date(2027, 2, 1), 404),
    ],
)
def test_pledge_campaign_not_accepting(client, donor, make_campaign, status, start, end, code):
    """UC07-E4."""
    r = _pledge(client, donor, make_campaign(status, start, end))
    assert r.status_code == code


# --- Luồng đầy đủ ---------------------------------------------------------------


@pytest.mark.db
def test_full_flow_pledged_received_delivered(client, donor, admin, campaign, db_session, upload_dir):
    """AC-D04: đi đủ pledged → received → delivered; tách "đã cam kết" và "đã nhận"."""
    pid = _pledge(client, donor, campaign, quantity=10).json()["id"]

    r = _receive(client, admin, pid, qty=8)  # BR-D09: nhận ít hơn cam kết
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "received"
    assert (body["quantity"], body["received_quantity"]) == (10, 8)
    assert body["instructions"] is None
    assert _item_progress(client, campaign) == (10, 8, 92)

    r = _deliver(client, admin, pid)
    assert r.status_code == 200
    assert r.json()["status"] == "delivered"
    assert r.json()["has_delivery_proof"] is True
    assert r.json()["delivery_note"] == "Đã trao tận tay"
    assert _item_progress(client, campaign) == (10, 8, 92)  # bàn giao không đổi số

    # Nhà hảo tâm thấy trạng thái mới trong lịch sử (UC07 bước 9)
    mine = client.get(f"{BASE}/me", headers=donor).json()
    assert mine["total"] == 1 and mine["items"][0]["status"] == "delivered"

    # Minh chứng: người cam kết và Admin tải được
    for h in (donor, admin):
        f = client.get(f"{BASE}/{pid}/proof", headers=h)
        assert f.status_code == 200 and f.content == PNG
        assert f.headers["content-type"] == "image/png"
        assert "attachment" in f.headers["content-disposition"]
    assert len(list((upload_dir / "in_kind").iterdir())) == 1

    actions = [log.action for log in list_entity_history(db_session, "in_kind_pledge", pid)]
    assert set(actions) == {"in_kind.pledge", "in_kind.receive", "in_kind.deliver"}


@pytest.mark.db
def test_received_more_than_pledged_and_remaining_not_negative(client, donor, admin, campaign):
    pid = _pledge(client, donor, campaign, item=1, quantity=40).json()["id"]
    _receive(client, admin, pid, qty=60)
    assert _item_progress(client, campaign, item=1) == (40, 60, 0)


@pytest.mark.db
def test_deliver_with_pdf(client, donor, admin, campaign):
    pid = _pledge(client, donor, campaign).json()["id"]
    _receive(client, admin, pid)
    assert _deliver(client, admin, pid, data=PDF, name="bien-ban.pdf").status_code == 200
    f = client.get(f"{BASE}/{pid}/proof", headers=donor)
    assert f.headers["content-type"] == "application/pdf"


# --- Sai thứ tự / thiếu minh chứng ---------------------------------------------


@pytest.mark.db
def test_deliver_before_receive_rejected(client, donor, admin, campaign):
    """UC07-E2."""
    pid = _pledge(client, donor, campaign).json()["id"]
    r = _deliver(client, admin, pid)
    assert r.status_code == 409
    assert r.json()["error"]["code"] == "invalid_status_transition"
    assert r.json()["error"]["details"] == {"from": "pledged", "to": "delivered"}


@pytest.mark.db
def test_receive_twice_rejected(client, donor, admin, campaign):
    pid = _pledge(client, donor, campaign).json()["id"]
    _receive(client, admin, pid, qty=10)
    assert _receive(client, admin, pid, qty=10).status_code == 409
    assert _item_progress(client, campaign) == (10, 10, 90)  # không cộng lần hai


@pytest.mark.db
def test_deliver_requires_proof(client, donor, admin, campaign, upload_dir):
    """UC07-E3."""
    pid = _pledge(client, donor, campaign).json()["id"]
    _receive(client, admin, pid)

    r = client.post(f"{BASE}/{pid}/deliver", headers=admin, data={"note": "x"})
    assert r.status_code == 400 and r.json()["error"]["code"] == "proof_required"

    r = _deliver(client, admin, pid, data=b"GIF89a fake", name="x.png")
    assert r.json()["error"]["code"] == "file_type_not_allowed"

    assert client.get(f"{BASE}/{pid}", headers=admin).json()["status"] == "received"
    assert not (upload_dir / "in_kind").exists()


@pytest.mark.db
def test_delivered_is_final(client, donor, admin, campaign):
    pid = _pledge(client, donor, campaign).json()["id"]
    _receive(client, admin, pid)
    _deliver(client, admin, pid)
    assert _deliver(client, admin, pid).status_code == 409
    assert client.post(f"{BASE}/{pid}/cancel", headers=donor).status_code == 409


# --- Huỷ --------------------------------------------------------------------


@pytest.mark.db
def test_donor_cancel_pledged(client, donor, campaign, db_session):
    """UC07-A1: huỷ → trừ số đã cam kết."""
    pid = _pledge(client, donor, campaign, quantity=10).json()["id"]
    _pledge(client, donor, campaign, quantity=5)

    r = client.post(f"{BASE}/{pid}/cancel", headers=donor, json={"reason": "Hết hàng"})

    assert r.status_code == 200
    assert r.json()["status"] == "cancelled" and r.json()["cancel_reason"] == "Hết hàng"
    assert _item_progress(client, campaign) == (5, 0, 100)
    actions = [log.action for log in list_entity_history(db_session, "in_kind_pledge", pid)]
    assert "in_kind.cancel" in actions


@pytest.mark.db
def test_donor_cancel_without_body(client, donor, campaign):
    pid = _pledge(client, donor, campaign).json()["id"]
    assert client.post(f"{BASE}/{pid}/cancel", headers=donor).status_code == 200


@pytest.mark.db
def test_cancel_after_received_rejected(client, donor, admin, campaign):
    """UC07-E2: huỷ khi đã received → từ chối."""
    pid = _pledge(client, donor, campaign).json()["id"]
    _receive(client, admin, pid)
    r = client.post(f"{BASE}/{pid}/cancel", headers=donor)
    assert r.status_code == 409
    assert r.json()["error"]["details"] == {"from": "received", "to": "cancelled"}


@pytest.mark.db
def test_cancel_twice_does_not_subtract_twice(client, donor, campaign):
    pid = _pledge(client, donor, campaign, quantity=10).json()["id"]
    client.post(f"{BASE}/{pid}/cancel", headers=donor)
    assert client.post(f"{BASE}/{pid}/cancel", headers=donor).status_code == 409
    assert _item_progress(client, campaign) == (0, 0, 100)


@pytest.mark.db
def test_cannot_cancel_someone_elses_pledge(client, donor, other, campaign):
    pid = _pledge(client, donor, campaign).json()["id"]
    assert client.post(f"{BASE}/{pid}/cancel", headers=other).status_code == 404
    assert client.get(f"{BASE}/{pid}", headers=other).status_code == 404


@pytest.mark.db
def test_admin_cancel_overdue_only_with_reason(client, donor, admin, campaign, monkeypatch, db_session):
    """UC07-A2."""
    pid = _pledge(client, donor, campaign, expected_date="2027-01-12").json()["id"]

    r = client.post(f"{BASE}/{pid}/admin-cancel", headers=admin, json={"reason": "Quá hạn"})
    assert r.status_code == 409 and r.json()["error"]["code"] == "pledge_not_overdue"

    monkeypatch.setattr(in_kind_service, "today_vn", lambda: date(2027, 1, 13))
    assert client.get(BASE, headers=admin, params={"overdue": True}).json()["total"] == 1

    r = client.post(f"{BASE}/{pid}/admin-cancel", headers=admin, json={"reason": "  "})
    assert r.status_code == 422

    r = client.post(f"{BASE}/{pid}/admin-cancel", headers=admin,
                    json={"reason": "Quá hạn 1 ngày, không liên lạc được"})
    assert r.status_code == 200
    assert r.json()["status"] == "cancelled" and r.json()["is_overdue"] is False
    assert _item_progress(client, campaign) == (0, 0, 100)
    actions = [log.action for log in list_entity_history(db_session, "in_kind_pledge", pid)]
    assert "in_kind.admin_cancel" in actions


@pytest.mark.db
def test_closed_campaign_still_processes_existing_pledges(client, donor, admin, campaign, db_session):
    """UC07-E4: chiến dịch đóng → không cam kết mới, cam kết cũ vẫn xử lý tiếp."""
    pid = _pledge(client, donor, campaign).json()["id"]
    db_session.get(Campaign, campaign[0]).status = CampaignStatus.CLOSED
    db_session.flush()

    assert _pledge(client, donor, campaign).status_code == 409
    assert _receive(client, admin, pid).status_code == 200
    assert _deliver(client, admin, pid).status_code == 200


# --- Quyền ------------------------------------------------------------------


@pytest.mark.db
def test_admin_endpoints_forbidden_for_users(client, donor, campaign):
    """UC07-E5."""
    pid = _pledge(client, donor, campaign).json()["id"]
    assert _receive(client, donor, pid).status_code == 403
    assert _deliver(client, donor, pid).status_code == 403
    assert client.post(f"{BASE}/{pid}/admin-cancel", headers=donor,
                       json={"reason": "x"}).status_code == 403
    assert client.get(BASE, headers=donor).status_code == 403


@pytest.mark.db
def test_proof_hidden_from_others(client, donor, other, admin, campaign):
    pid = _pledge(client, donor, campaign).json()["id"]
    _receive(client, admin, pid)
    _deliver(client, admin, pid)
    assert client.get(f"{BASE}/{pid}/proof", headers=other).status_code == 404
    assert client.get(f"{BASE}/{pid}/proof").status_code == 401


@pytest.mark.db
def test_proof_missing_before_delivery(client, donor, campaign):
    pid = _pledge(client, donor, campaign).json()["id"]
    r = client.get(f"{BASE}/{pid}/proof", headers=donor)
    assert r.status_code == 404 and r.json()["error"]["code"] == "file_missing"


# --- Danh sách --------------------------------------------------------------


@pytest.mark.db
def test_my_pledges_only_mine(client, donor, other, campaign):
    _pledge(client, donor, campaign)
    _pledge(client, donor, campaign, item=1)
    _pledge(client, other, campaign)

    mine = client.get(f"{BASE}/me", headers=donor).json()
    assert mine["total"] == 2
    assert [i["item_name"] for i in mine["items"]] == ["Gạo", "Áo ấm"]  # mới nhất trước


@pytest.mark.db
def test_admin_list_filters(client, donor, other, admin, campaign, make_campaign):
    a = _pledge(client, donor, campaign).json()["id"]
    _pledge(client, other, campaign, item=1)
    _pledge(client, donor, make_campaign())
    _receive(client, admin, a)

    def total(**params):
        return client.get(BASE, headers=admin, params=params).json()["total"]

    assert total() == 3
    assert total(campaign_id=campaign[0]) == 2
    assert total(item_id=campaign[1][1]) == 1
    assert total(status="received") == 1
    assert total(overdue=False) == 3

    item = client.get(BASE, headers=admin, params={"status": "received"}).json()["items"][0]
    assert item["donor_name"] == "Lê Văn Tốt" and item["campaign_title"] == "Áo ấm cho em"
    assert client.get(BASE, headers=admin, params={"status": "lost"}).status_code == 422


# --- DB --------------------------------------------------------------------


@pytest.mark.db
def test_db_trigger_blocks_illegal_transitions(client, donor, admin, campaign, db_session):
    """Lớp bảo vệ cuối: sửa DB trực tiếp cũng không chuyển sai thứ tự / sửa trạng thái cuối."""
    pid = _pledge(client, donor, campaign).json()["id"]

    with pytest.raises(DBAPIError, match="không được chuyển pledged → delivered"):
        with db_session.begin_nested():
            db_session.execute(text(
                "UPDATE in_kind_pledges SET status='delivered', received_quantity=1, "
                "delivery_proof='x' WHERE id=:id"), {"id": pid})

    client.post(f"{BASE}/{pid}/cancel", headers=donor)
    with pytest.raises(DBAPIError, match="đã cancelled"):
        with db_session.begin_nested():
            db_session.execute(text("UPDATE in_kind_pledges SET status='pledged' WHERE id=:id"),
                               {"id": pid})
    with pytest.raises(DBAPIError, match="không được xoá"):
        with db_session.begin_nested():
            db_session.execute(text("DELETE FROM in_kind_pledges WHERE id=:id"), {"id": pid})


@pytest.mark.db
def test_db_check_constraints(client, donor, campaign, db_session):
    pid = _pledge(client, donor, campaign).json()["id"]
    with pytest.raises(DBAPIError, match="received_has_quantity"):
        with db_session.begin_nested():
            db_session.execute(text("UPDATE in_kind_pledges SET status='received' WHERE id=:id"),
                               {"id": pid})
    with pytest.raises(DBAPIError, match="pledged_non_negative"):
        with db_session.begin_nested():
            db_session.execute(text(
                "UPDATE campaign_needed_items SET pledged_quantity = -1 WHERE id=:id"),
                {"id": campaign[1][0]})
    assert db_session.get(InKindPledge, pid).status.value == "pledged"
