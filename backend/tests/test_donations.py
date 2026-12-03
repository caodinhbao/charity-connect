from datetime import date

import pytest
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

from app.modules.audit.service import list_entity_history
from app.modules.auth.models import User
from app.modules.campaigns import service as campaigns_service
from app.modules.campaigns.models import Campaign, CampaignStatus
from app.modules.donations import signing
from app.modules.donations.models import Donation, PaymentCallback
from app.modules.profiles.models import BeneficiaryProfile, ProfileStatus
from app.scripts.create_admin import create_admin

BASE = "/api/v1/donations"
CALLBACK = f"{BASE}/callback"
TODAY = date(2027, 1, 10)


@pytest.fixture(autouse=True)
def frozen_today(monkeypatch):
    monkeypatch.setattr(campaigns_service, "today_vn", lambda: TODAY)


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
        c = Campaign(profile_id=p.id, created_by=admin_id, title="Chiến dịch", description="Mô tả",
                     goal_amount=1_000_000, start_date=start, end_date=end, status=status)
        db_session.add(c)
        db_session.flush()
        return c.id

    return make


@pytest.fixture
def campaign(make_campaign):
    return make_campaign()


def _donate(client, headers, campaign_id, key="key-00000001", amount=50_000, **kw):
    return client.post(BASE, headers=headers, json={
        "campaign_id": campaign_id, "amount": amount, "idempotency_key": key, **kw,
    })


def _callback(client, payment_ref, result="success", amount=50_000, secret=None, body=None):
    body = body or signing.encode_payload(
        {"payment_ref": payment_ref, "result": result, "amount": amount}
    )
    return client.post(CALLBACK, content=body, headers={
        "Content-Type": "application/json",
        "X-Signature": signing.sign(body, secret),
    })


def _ref(db_session, donation_id) -> str:
    return db_session.get(Donation, donation_id).payment_ref


def _raised(db_session, campaign_id) -> int:
    db_session.expire_all()
    return db_session.get(Campaign, campaign_id).raised_amount


# --- Tạo giao dịch ---------------------------------------------------------------


@pytest.mark.db
def test_create_pending_donation(client, donor, campaign, db_session):
    res = _donate(client, donor, campaign, message="  Chúc bé mau khoẻ ", is_anonymous=True)

    assert res.status_code == 201
    body = res.json()
    assert body["status"] == "pending"
    assert body["message"] == "Chúc bé mau khoẻ" and body["is_anonymous"] is True
    assert body["payment_url"].startswith("/api/v1/sandbox/pay/")
    assert _raised(db_session, campaign) == 0  # pending không cộng tiền (BR-C06)
    assert list_entity_history(db_session, "donation", body["id"])[0].action == "donation.create"


@pytest.mark.db
def test_create_requires_login(client, campaign):
    assert _donate(client, {}, campaign).status_code == 401


@pytest.mark.db
@pytest.mark.parametrize("amount", [9_999, 0, -10_000, 50_000.5, "50000", 1_000_000_001])
def test_amount_validation(client, donor, campaign, amount):
    """BR-D03, UC06-E5."""
    res = _donate(client, donor, campaign, amount=amount)
    assert res.status_code == 422
    assert "amount" in {d["field"] for d in res.json()["error"]["details"]}


@pytest.mark.db
@pytest.mark.parametrize("key", ["short", "có dấu cách!", "x" * 65])
def test_idempotency_key_format(client, donor, campaign, key):
    assert _donate(client, donor, campaign, key=key).status_code == 422


@pytest.mark.db
def test_same_key_returns_existing(client, donor, campaign, db_session):
    """BR-D02, UC06-E2."""
    first = _donate(client, donor, campaign).json()

    again = _donate(client, donor, campaign)

    assert again.status_code == 200
    assert again.json()["id"] == first["id"]
    assert db_session.query(Donation).count() == 1


@pytest.mark.db
def test_same_key_different_request_conflicts(client, donor, campaign):
    first = _donate(client, donor, campaign).json()

    res = _donate(client, donor, campaign, amount=100_000)

    assert res.status_code == 409
    assert res.json()["error"]["code"] == "idempotency_key_reused"
    assert res.json()["error"]["details"] == {"donation_id": first["id"]}


@pytest.mark.db
def test_key_is_scoped_per_donor(client, donor, other, campaign):
    """Người khác dùng trùng key không lấy được giao dịch của mình."""
    mine = _donate(client, donor, campaign).json()

    theirs = _donate(client, other, campaign)

    assert theirs.status_code == 201
    assert theirs.json()["id"] != mine["id"]


@pytest.mark.db
def test_cannot_donate_to_draft_closed_or_unstarted(client, donor, make_campaign):
    """BR-D04, BR-C04, UC06-E6."""
    draft = make_campaign(CampaignStatus.DRAFT)
    closed = make_campaign(CampaignStatus.CLOSED)
    expired = make_campaign(end=date(2027, 1, 9))
    future = make_campaign(start=date(2027, 1, 11))

    assert _donate(client, donor, draft, key="key-draft01").status_code == 404
    for i, cid in enumerate((closed, expired, future)):
        res = _donate(client, donor, cid, key=f"key-closed{i}")
        assert res.status_code == 409
        assert res.json()["error"]["code"] == "campaign_not_accepting"
    assert _donate(client, donor, 999_999).status_code == 404


# --- Callback ---------------------------------------------------------------------


@pytest.mark.db
def test_success_callback_confirms_and_adds_amount(client, donor, campaign, db_session):
    did = _donate(client, donor, campaign).json()["id"]

    res = _callback(client, _ref(db_session, did))

    assert res.status_code == 200
    assert res.json() == {"donation_id": did, "status": "confirmed", "outcome": "applied"}
    assert _raised(db_session, campaign) == 50_000
    d = client.get(f"{BASE}/{did}", headers=donor).json()
    assert d["status"] == "confirmed" and d["confirmed_at"] and d["payment_url"] is None
    last = list_entity_history(db_session, "donation", did)[-1]
    assert (last.action, last.actor_id, last.after["status"]) == ("donation.confirm", None,
                                                                  "confirmed")


@pytest.mark.db
def test_duplicate_callback_does_not_add_twice(client, donor, campaign, db_session):
    """BR-D02, UC06-E3."""
    did = _donate(client, donor, campaign).json()["id"]
    ref = _ref(db_session, did)
    _callback(client, ref)

    for result in ("success", "failed"):
        res = _callback(client, ref, result=result)
        assert res.status_code == 200
        assert res.json()["outcome"] == "duplicate"
        assert res.json()["status"] == "confirmed"

    assert _raised(db_session, campaign) == 50_000
    outcomes = [c.outcome.value for c in db_session.query(PaymentCallback).order_by("id")]
    assert outcomes == ["applied", "duplicate", "duplicate"]


@pytest.mark.db
def test_failed_callback(client, donor, campaign, db_session):
    """UC06-E1: thất bại không cộng tiền; callback thành công đến sau cũng không đổi."""
    did = _donate(client, donor, campaign).json()["id"]
    ref = _ref(db_session, did)

    assert _callback(client, ref, result="failed").json()["status"] == "failed"
    assert _callback(client, ref).json() == {"donation_id": did, "status": "failed",
                                            "outcome": "duplicate"}
    assert _raised(db_session, campaign) == 0
    assert list_entity_history(db_session, "donation", did)[-1].action == "donation.fail"


@pytest.mark.db
def test_invalid_signature_rejected(client, donor, campaign, db_session):
    """UC06-E4."""
    did = _donate(client, donor, campaign).json()["id"]
    ref = _ref(db_session, did)

    forged = _callback(client, ref, secret="khoa-cua-ke-gian")
    missing = client.post(CALLBACK, content=signing.encode_payload(
        {"payment_ref": ref, "result": "success", "amount": 50_000}))

    for res in (forged, missing):
        assert res.status_code == 401
        assert res.json()["error"]["code"] == "invalid_signature"
    assert client.get(f"{BASE}/{did}", headers=donor).json()["status"] == "pending"
    assert _raised(db_session, campaign) == 0
    logs = db_session.query(PaymentCallback).all()
    assert [(c.signature_valid, c.outcome.value) for c in logs] == [(False, "rejected")] * 2


@pytest.mark.db
def test_tampered_body_rejected(client, donor, campaign, db_session):
    """Chữ ký đúng cho body gốc, nhưng body bị sửa số tiền trên đường đi."""
    did = _donate(client, donor, campaign).json()["id"]
    original = signing.encode_payload(
        {"payment_ref": _ref(db_session, did), "result": "success", "amount": 50_000})
    tampered = original.replace(b"50000", b"99999")

    res = client.post(CALLBACK, content=tampered,
                      headers={"X-Signature": signing.sign(original)})

    assert res.status_code == 401


@pytest.mark.db
def test_amount_mismatch_keeps_pending(client, donor, campaign, db_session):
    did = _donate(client, donor, campaign).json()["id"]

    res = _callback(client, _ref(db_session, did), amount=10_000)

    assert res.status_code == 400
    assert res.json()["error"]["code"] == "amount_mismatch"
    assert client.get(f"{BASE}/{did}", headers=donor).json()["status"] == "pending"
    assert db_session.query(PaymentCallback).one().reason == "amount_mismatch"


@pytest.mark.db
def test_unknown_ref_and_malformed_body(client):
    assert _callback(client, "khong-ton-tai").json()["error"]["code"] == "payment_not_found"
    res = _callback(client, None, body=b'{"foo": 1}')
    assert res.status_code == 400
    assert res.json()["error"]["code"] == "invalid_callback"


# --- Sandbox -----------------------------------------------------------------------


@pytest.mark.db
def test_sandbox_success_flow(client, donor, campaign, db_session):
    body = _donate(client, donor, campaign, amount=150_000).json()

    page = client.get(body["payment_url"])
    assert page.status_code == 200
    assert "150.000 đ" in page.text and "SANDBOX" in page.text

    done = client.post(body["payment_url"], data={"result": "success"})
    assert done.status_code == 200 and "Thanh toán thành công" in done.text
    assert _raised(db_session, campaign) == 150_000
    # Tự quay về trang kết quả của FE (S-D02)
    result_url = f"http://localhost:3000/donations/{body['id']}/result"
    assert f"<meta http-equiv='refresh' content='2;url={result_url}'>" in done.text

    # Bấm lại (F5) không cộng thêm
    client.post(body["payment_url"], data={"result": "success"})
    assert _raised(db_session, campaign) == 150_000
    assert "Thanh toán thành công" in client.get(body["payment_url"]).text


@pytest.mark.db
def test_sandbox_failed_flow(client, donor, campaign, db_session):
    url = _donate(client, donor, campaign).json()["payment_url"]

    done = client.post(url, data={"result": "failed"})

    assert "Thanh toán thất bại" in done.text
    assert _raised(db_session, campaign) == 0


@pytest.mark.db
def test_sandbox_unknown_ref(client):
    assert client.get("/api/v1/sandbox/pay/abc").status_code == 404


# --- Xem, lịch sử, người ủng hộ, Admin ---------------------------------------------


@pytest.mark.db
def test_view_permissions(client, donor, other, admin, campaign):
    did = _donate(client, donor, campaign).json()["id"]

    assert client.get(f"{BASE}/{did}", headers=donor).status_code == 200
    assert client.get(f"{BASE}/{did}", headers=admin).status_code == 200
    assert client.get(f"{BASE}/{did}", headers=other).status_code == 404
    assert client.get(f"{BASE}/{did}").status_code == 401


@pytest.mark.db
def test_my_history(client, donor, other, campaign):
    mine = [_donate(client, donor, campaign, key=f"key-mine-{i}").json()["id"] for i in range(2)]
    _donate(client, other, campaign, key="key-other-1")

    res = client.get(f"{BASE}/me", headers=donor).json()

    assert [d["id"] for d in res["items"]] == mine[::-1]
    assert res["items"][0]["campaign_title"] == "Chiến dịch"


@pytest.mark.db
def test_public_donors_only_confirmed_and_anonymous(client, donor, other, campaign, db_session):
    """S-D04, BR-D06."""
    a = _donate(client, donor, campaign, key="key-donor-a").json()["id"]
    b = _donate(client, other, campaign, key="key-other-b", amount=20_000,
                is_anonymous=True).json()["id"]
    _donate(client, donor, campaign, key="key-pending")  # pending – không hiện
    _callback(client, _ref(db_session, a))
    _callback(client, _ref(db_session, b), amount=20_000)

    res = client.get(f"{BASE}/campaigns/{campaign}/donors")

    assert res.status_code == 200
    rows = [(r["name"], r["amount"]) for r in res.json()["items"]]
    assert sorted(rows) == [("Lê Văn Tốt", 50_000), ("Ẩn danh", 20_000)]
    assert "Người khác" not in res.text and "donor_id" not in res.text


@pytest.mark.db
def test_donors_of_draft_campaign_hidden(client, make_campaign):
    draft = make_campaign(CampaignStatus.DRAFT)
    assert client.get(f"{BASE}/campaigns/{draft}/donors").status_code == 404


@pytest.mark.db
def test_admin_list_and_filters(client, donor, admin, make_campaign, db_session):
    c1, c2 = make_campaign(), make_campaign()
    d1 = _donate(client, donor, c1, key="key-c1-0001").json()["id"]
    d2 = _donate(client, donor, c2, key="key-c2-0001").json()["id"]
    _callback(client, _ref(db_session, d1))

    ids = lambda **q: [d["id"] for d in client.get(BASE, params=q, headers=admin).json()["items"]]

    assert ids() == [d2, d1]
    assert ids(campaign_id=c1) == [d1]
    assert ids(status="pending") == [d2]
    row = client.get(BASE, headers=admin).json()["items"][0]
    assert row["donor_name"] == "Lê Văn Tốt" and row["payment_ref"]
    assert client.get(BASE, headers=donor).status_code == 403


# --- Ràng buộc DB (BR-D05) ------------------------------------------------------------


@pytest.mark.db
def test_db_blocks_changing_final_donation(client, donor, campaign, db_session):
    did = _donate(client, donor, campaign).json()["id"]
    _callback(client, _ref(db_session, did))

    for sql in (f"UPDATE donations SET amount = 1 WHERE id = {did}",
                f"UPDATE donations SET status = 'pending' WHERE id = {did}",
                f"DELETE FROM donations WHERE id = {did}"):
        with pytest.raises(DBAPIError, match="không được"), db_session.begin_nested():
            db_session.execute(text(sql))


@pytest.mark.db
def test_db_requires_min_amount(db_session, donor, campaign):
    uid = db_session.query(User.id).filter_by(email="donor@example.com").scalar()
    with pytest.raises(DBAPIError), db_session.begin_nested():
        db_session.execute(text(
            "INSERT INTO donations (campaign_id, donor_id, amount, idempotency_key, payment_ref) "
            f"VALUES ({campaign}, {uid}, 5000, 'k-00000001', 'ref-1')"
        ))
