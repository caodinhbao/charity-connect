"""D04 – Thu chi công khai + quản lý khoản chi (UC04)."""

import secrets
from datetime import date, datetime, timezone

import pytest
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

from app.core.config import get_settings
from app.modules.audit.service import list_entity_history
from app.modules.auth.models import User
from app.modules.campaigns import service as campaigns_service
from app.modules.campaigns.models import Campaign, CampaignStatus
from app.modules.donations.models import Donation, DonationStatus
from app.modules.finance import service as finance_service
from app.modules.finance.models import Expense
from app.modules.profiles.models import BeneficiaryProfile, ProfileStatus
from app.scripts.create_admin import create_admin

BASE = "/api/v1/finance"
TODAY = date(2027, 1, 20)
PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 100
PDF = b"%PDF-1.4 hoa don"


@pytest.fixture(autouse=True)
def frozen_today(monkeypatch):
    monkeypatch.setattr(campaigns_service, "today_vn", lambda: TODAY)
    monkeypatch.setattr(finance_service, "today_vn", lambda: TODAY)


@pytest.fixture(autouse=True)
def upload_dir(monkeypatch, tmp_path):
    monkeypatch.setattr(get_settings(), "upload_dir", str(tmp_path))


def _register(client, email, name):
    body = client.post("/api/v1/auth/register",
                       json={"email": email, "password": "matkhau123", "full_name": name}).json()
    return body["user"]["id"], {"Authorization": f"Bearer {body['access_token']}"}


@pytest.fixture
def admin(client, db_session):
    create_admin(db_session, "admin@example.com", "Admin12345", "Admin")
    token = client.post("/api/v1/auth/login",
                        json={"email": "admin@example.com", "password": "Admin12345"}).json()
    return {"Authorization": f"Bearer {token['access_token']}"}


@pytest.fixture
def donor(client):
    return _register(client, "donor@example.com", "Lê Văn Tốt")


@pytest.fixture
def make_campaign(db_session, admin):
    admin_id = db_session.query(User.id).filter_by(email="admin@example.com").scalar()

    def make(title="Viện phí cho bác Tư", status=CampaignStatus.PUBLISHED):
        p = BeneficiaryProfile(owner_id=admin_id, status=ProfileStatus.APPROVED,
                               phone="0909000111", address="12 Ngõ Riêng Tư")
        db_session.add(p)
        db_session.flush()
        c = Campaign(profile_id=p.id, created_by=admin_id, title=title, description="Mô tả",
                     goal_amount=10_000_000, start_date=date(2027, 1, 1), end_date=date(2027, 3, 1),
                     status=status)
        db_session.add(c)
        db_session.flush()
        return c.id

    return make


@pytest.fixture
def donate(db_session):
    """Tạo giao dịch trực tiếp; confirmed thì cộng raised_amount như luồng thật."""

    def make(campaign_id, donor_id, amount, status=DonationStatus.CONFIRMED, anonymous=False,
             at=datetime(2027, 1, 5, 3, 0, tzinfo=timezone.utc)):
        d = Donation(campaign_id=campaign_id, donor_id=donor_id, amount=amount, status=status,
                     is_anonymous=anonymous, idempotency_key=secrets.token_hex(8),
                     payment_ref=secrets.token_hex(16),
                     confirmed_at=at if status == DonationStatus.CONFIRMED else None)
        db_session.add(d)
        if status == DonationStatus.CONFIRMED:
            db_session.get(Campaign, campaign_id).raised_amount += amount
        db_session.flush()
        return d.id

    return make


@pytest.fixture
def funded(make_campaign, donate, donor):
    """Chiến dịch có 5 triệu đã xác nhận (+ 1 pending, 1 failed không được tính)."""
    cid = make_campaign()
    donor_id, _ = donor
    donate(cid, donor_id, 3_000_000)
    donate(cid, donor_id, 2_000_000, anonymous=True, at=datetime(2027, 1, 12, 3, 0, tzinfo=timezone.utc))
    donate(cid, donor_id, 900_000, status=DonationStatus.PENDING)
    donate(cid, donor_id, 700_000, status=DonationStatus.FAILED)
    return cid


def _expense(client, headers, campaign_id, amount=1_000_000, spent_on="2027-01-15",
             file=("hoa-don.pdf", PDF), public=True, description="Thanh toán viện phí đợt 1", **extra):
    files = {"file": (file[0], file[1], "application/octet-stream")} if file else None
    return client.post(f"{BASE}/expenses", headers=headers, files=files, data={
        "campaign_id": campaign_id, "amount": amount, "spent_on": spent_on,
        "description": description, "receipt_public": str(public).lower(),
        "payee": "Bệnh viện Trung ương Huế", **extra,
    })


# --- Ghi nhận khoản chi --------------------------------------------------------------------


@pytest.mark.db
def test_create_expense(client, admin, funded, db_session):
    res = _expense(client, admin, funded, category="y-te")
    assert res.status_code == 201, res.text
    body = res.json()
    assert body["ref"] == f"CHI-{body['id']}"
    assert body["status"] == "recorded" and body["amount"] == 1_000_000
    assert body["receipt_public"] is True and body["receipt_name"] == "hoa-don.pdf"
    assert body["created_by_name"] == "Admin"

    history = list_entity_history(db_session, "expense", body["id"])
    assert [h.action for h in history] == ["expense.create"]


@pytest.mark.db
def test_expense_requires_admin(client, donor, funded):
    _, headers = donor
    assert _expense(client, headers, funded).status_code == 403
    assert _expense(client, {}, funded).status_code == 401


@pytest.mark.db
def test_expense_requires_receipt(client, admin, funded):
    res = _expense(client, admin, funded, file=None)
    assert res.status_code == 400 and res.json()["error"]["code"] == "receipt_required"
    res = _expense(client, admin, funded, file=("x.exe", b"MZ\x90\x00"))
    assert res.json()["error"]["code"] == "file_type_not_allowed"


@pytest.mark.db
def test_expense_cannot_exceed_confirmed_income(client, admin, funded):
    """Chỉ tính 5 triệu đã xác nhận – pending/failed không làm tăng số dư."""
    assert _expense(client, admin, funded, amount=3_000_000).status_code == 201
    res = _expense(client, admin, funded, amount=2_000_001)
    assert res.status_code == 409
    err = res.json()["error"]
    assert err["code"] == "insufficient_balance" and err["details"]["balance"] == 2_000_000
    assert _expense(client, admin, funded, amount=2_000_000).status_code == 201


@pytest.mark.db
@pytest.mark.parametrize("spent_on", ["2027-01-21", "2026-12-31"], ids=["future", "before-start"])
def test_expense_date_rules(client, admin, funded, spent_on):
    res = _expense(client, admin, funded, spent_on=spent_on)
    assert res.status_code == 400 and res.json()["error"]["code"] == "invalid_spent_on"


@pytest.mark.db
@pytest.mark.parametrize("field,value", [("amount", "0"), ("amount", "1.5"), ("description", "")])
def test_expense_validation(client, admin, funded, field, value):
    assert _expense(client, admin, funded, **{field: value}).status_code == 422


@pytest.mark.db
def test_expense_blank_description(client, admin, funded):
    assert _expense(client, admin, funded, description="   ").status_code == 400


@pytest.mark.db
def test_no_expense_on_draft_campaign(client, admin, make_campaign):
    cid = make_campaign(status=CampaignStatus.DRAFT)
    assert _expense(client, admin, cid).status_code == 404


# --- Không sửa / xoá; huỷ có lý do ---------------------------------------------------------


@pytest.mark.db
def test_void_expense(client, admin, funded, db_session):
    xid = _expense(client, admin, funded, amount=5_000_000).json()["id"]
    assert _expense(client, admin, funded, amount=1).status_code == 409  # hết số dư

    assert client.post(f"{BASE}/expenses/{xid}/void", headers=admin, json={"reason": " "}).status_code == 422
    res = client.post(f"{BASE}/expenses/{xid}/void", headers=admin, json={"reason": "Nhập nhầm số tiền"})
    assert res.status_code == 200
    assert res.json()["status"] == "voided" and res.json()["void_reason"] == "Nhập nhầm số tiền"

    again = client.post(f"{BASE}/expenses/{xid}/void", headers=admin, json={"reason": "x"})
    assert again.json()["error"]["code"] == "expense_already_voided"
    # Huỷ xong được ghi lại khoản đúng
    assert _expense(client, admin, funded, amount=4_000_000).status_code == 201
    summary = client.get(f"{BASE}/summary", params={"campaign_id": funded}).json()
    assert summary["total_expense"] == 4_000_000 and summary["expense_count"] == 1

    actions = [h.action for h in list_entity_history(db_session, "expense", xid)]
    assert actions == ["expense.create", "expense.void"]


@pytest.mark.db
@pytest.mark.parametrize("sql", [
    "UPDATE expenses SET amount = 1 WHERE id = :id",
    "UPDATE expenses SET description = 'sửa' WHERE id = :id",
    "DELETE FROM expenses WHERE id = :id",
])
def test_db_blocks_editing_expense(client, admin, funded, db_session, sql):
    xid = _expense(client, admin, funded).json()["id"]
    with pytest.raises(DBAPIError):
        with db_session.begin_nested():
            db_session.execute(text(sql), {"id": xid})


@pytest.mark.db
def test_db_blocks_editing_voided_expense(client, admin, funded, db_session):
    xid = _expense(client, admin, funded).json()["id"]
    client.post(f"{BASE}/expenses/{xid}/void", headers=admin, json={"reason": "Sai"})
    with pytest.raises(DBAPIError):
        with db_session.begin_nested():
            db_session.execute(text("UPDATE expenses SET status = 'recorded' WHERE id = :id"), {"id": xid})


# --- Chứng từ ------------------------------------------------------------------------------


@pytest.mark.db
def test_receipt_visibility(client, admin, donor, funded, db_session):
    _, headers = donor
    public_id = _expense(client, admin, funded, public=True).json()["id"]
    private_id = _expense(client, admin, funded, public=False, file=("bien-nhan.png", PNG)).json()["id"]

    res = client.get(f"{BASE}/expenses/{public_id}/receipt")
    assert res.status_code == 200 and res.content == PDF
    assert "attachment" in res.headers["content-disposition"]
    # Chứng từ chưa công khai: khách / nhà hảo tâm → 404, Admin tải được
    assert client.get(f"{BASE}/expenses/{private_id}/receipt").status_code == 404
    assert client.get(f"{BASE}/expenses/{private_id}/receipt", headers=headers).status_code == 404
    assert client.get(f"{BASE}/expenses/{private_id}/receipt", headers=admin).content == PNG

    # Tắt công khai → khách hết xem được; có audit
    res = client.put(f"{BASE}/expenses/{public_id}/receipt-visibility", headers=admin, json={"public": False})
    assert res.json()["receipt_public"] is False
    assert client.get(f"{BASE}/expenses/{public_id}/receipt").status_code == 404
    actions = [h.action for h in list_entity_history(db_session, "expense", public_id)]
    assert actions == ["expense.create", "expense.receipt_visibility"]


@pytest.mark.db
def test_voided_receipt_hidden_from_public(client, admin, funded):
    xid = _expense(client, admin, funded).json()["id"]
    client.post(f"{BASE}/expenses/{xid}/void", headers=admin, json={"reason": "Sai"})
    assert client.get(f"{BASE}/expenses/{xid}/receipt").status_code == 404


# --- Báo cáo công khai ---------------------------------------------------------------------


@pytest.mark.db
def test_summary_matches_confirmed_income(client, admin, funded):
    _expense(client, admin, funded, amount=1_500_000)
    s = client.get(f"{BASE}/summary", params={"campaign_id": funded}).json()
    assert s["total_income"] == 5_000_000 and s["income_count"] == 2  # không tính pending/failed
    assert s["total_expense"] == 1_500_000 and s["balance"] == 3_500_000
    # Khớp số "đã nhận" trên trang chiến dịch (BR-C06)
    assert s["campaign"]["raised_amount"] == s["total_income"]
    assert client.get(f"/api/v1/campaigns/{funded}").json()["raised_amount"] == s["total_income"]


@pytest.mark.db
def test_summary_all_and_date_range(client, admin, funded, make_campaign, donate, donor):
    other = make_campaign(title="Sách vở cho em")
    donate(other, donor[0], 1_000_000, at=datetime(2027, 1, 18, 3, 0, tzinfo=timezone.utc))
    _expense(client, admin, funded, amount=500_000, spent_on="2027-01-15")

    s = client.get(f"{BASE}/summary").json()
    assert (s["total_income"], s["total_expense"], s["balance"]) == (6_000_000, 500_000, 5_500_000)

    s = client.get(f"{BASE}/summary", params={"from": "2027-01-10", "to": "2027-01-15"}).json()
    assert (s["total_income"], s["income_count"], s["total_expense"]) == (2_000_000, 1, 500_000)

    res = client.get(f"{BASE}/summary", params={"from": "2027-01-15", "to": "2027-01-10"})
    assert res.json()["error"]["code"] == "invalid_date_range"


@pytest.mark.db
def test_date_range_uses_vietnam_time(client, funded, donate, donor):
    # 17:30 UTC ngày 14 = 00:30 ngày 15 giờ Việt Nam
    donate(funded, donor[0], 100_000, at=datetime(2027, 1, 14, 17, 30, tzinfo=timezone.utc))
    s = client.get(f"{BASE}/summary", params={"campaign_id": funded, "from": "2027-01-15", "to": "2027-01-15"}).json()
    assert s["total_income"] == 100_000


@pytest.mark.db
def test_draft_campaign_not_in_reports(client, make_campaign, funded):
    draft = make_campaign(title="Nháp", status=CampaignStatus.DRAFT)
    assert client.get(f"{BASE}/summary", params={"campaign_id": draft}).status_code == 404
    assert client.get(f"{BASE}/ledger", params={"campaign_id": draft}).status_code == 404
    ids = [c["campaign"]["id"] for c in client.get(f"{BASE}/campaigns").json()["items"]]
    assert ids == [funded]


@pytest.mark.db
def test_campaign_finances(client, admin, funded, make_campaign):
    empty = make_campaign(title="Chưa có ai ủng hộ")
    _expense(client, admin, funded, amount=1_000_000)
    page = client.get(f"{BASE}/campaigns").json()
    assert page["total"] == 2
    rows = {r["campaign"]["id"]: r for r in page["items"]}
    assert (rows[funded]["total_income"], rows[funded]["total_expense"], rows[funded]["balance"]) == (
        5_000_000, 1_000_000, 4_000_000)
    assert rows[empty]["total_income"] == 0 and rows[empty]["campaign"]["progress_percent"] == 0


@pytest.mark.db
def test_ledger_merges_income_and_expense(client, admin, funded):
    _expense(client, admin, funded, amount=1_000_000, spent_on="2027-01-08", public=True)
    _expense(client, admin, funded, amount=500_000, spent_on="2027-01-15", public=False,
             file=("bien-nhan.png", PNG), description="Mua thuốc")

    page = client.get(f"{BASE}/ledger", params={"campaign_id": funded}).json()
    assert page["total"] == 4
    rows = page["items"]
    # Mới nhất trước: chi 15/1, thu 12/1 (ẩn danh), chi 8/1, thu 5/1
    assert [(r["type"], r["date"]) for r in rows] == [
        ("expense", "2027-01-15"), ("income", "2027-01-12"),
        ("expense", "2027-01-08"), ("income", "2027-01-05"),
    ]
    assert rows[1]["description"] == "Quyên góp ẩn danh" and rows[1]["ref"].startswith("GD-")
    assert rows[3]["description"] == "Quyên góp từ Lê Văn Tốt"
    assert rows[0]["receipt_url"] is None  # chứng từ chưa công khai
    assert rows[2]["receipt_url"].endswith("/receipt")
    assert rows[2]["payee"] == "Bệnh viện Trung ương Huế"
    assert all(r["campaign_title"] == "Viện phí cho bác Tư" for r in rows)

    # Không lộ dữ liệu riêng tư của hồ sơ / người quyên góp
    raw = str(page)
    assert "0909000111" not in raw and "Ngõ Riêng Tư" not in raw and "donor@example.com" not in raw


@pytest.mark.db
def test_ledger_pagination_and_type_filter(client, admin, funded):
    for day in (6, 7, 8):
        _expense(client, admin, funded, amount=100_000, spent_on=f"2027-01-0{day}")
    p1 = client.get(f"{BASE}/ledger", params={"page_size": 2}).json()
    p2 = client.get(f"{BASE}/ledger", params={"page_size": 2, "page": 2}).json()
    p3 = client.get(f"{BASE}/ledger", params={"page_size": 2, "page": 3}).json()
    assert p1["total"] == 5 and p1["total_pages"] == 3
    refs = [r["ref"] for p in (p1, p2, p3) for r in p["items"]]
    assert len(refs) == 5 and len(set(refs)) == 5
    dates = [r["date"] for p in (p1, p2, p3) for r in p["items"]]
    assert dates == sorted(dates, reverse=True)

    only = client.get(f"{BASE}/ledger", params={"type": "expense"}).json()
    assert only["total"] == 3 and {r["type"] for r in only["items"]} == {"expense"}


@pytest.mark.db
def test_voided_expense_not_in_public_ledger(client, admin, funded):
    xid = _expense(client, admin, funded).json()["id"]
    client.post(f"{BASE}/expenses/{xid}/void", headers=admin, json={"reason": "Sai"})
    rows = client.get(f"{BASE}/ledger", params={"type": "expense"}).json()
    assert rows["total"] == 0
    # Admin vẫn thấy để đối soát
    admin_list = client.get(f"{BASE}/expenses", headers=admin, params={"status": "voided"}).json()
    assert [x["id"] for x in admin_list["items"]] == [xid]


@pytest.mark.db
def test_admin_list_requires_admin(client, donor):
    assert client.get(f"{BASE}/expenses", headers=donor[1]).status_code == 403


@pytest.mark.db
def test_expense_model_registered(db_session):
    assert db_session.query(Expense).count() == 0


# --- Cho chatbot (BR-R01) ------------------------------------------------------------------


@pytest.mark.db
def test_public_facts_for_chatbot(client, admin, funded, make_campaign, db_session):
    _expense(client, admin, funded, amount=1_000_000, spent_on="2027-01-15", description="Viện phí đợt 1")
    empty = make_campaign(title="Chưa có thu chi")
    draft = make_campaign(title="Nháp", status=CampaignStatus.DRAFT)

    facts = finance_service.public_facts(db_session, {funded, empty, draft})
    assert set(facts) == {funded, empty}  # nháp không có trong ngữ cảnh chatbot
    assert facts[funded].startswith("Thu chi công khai: tổng thu đã xác nhận 5.000.000 đồng, tổng chi 1.000.000 đồng")
    assert "15/01/2027 Viện phí đợt 1 (Bệnh viện Trung ương Huế): 1.000.000 đồng" in facts[funded]
    assert "khoản chi gần nhất" not in facts[empty] and "số dư 0 đồng" in facts[empty]
    assert finance_service.public_facts(db_session, set()) == {}
