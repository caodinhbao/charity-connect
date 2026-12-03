from datetime import date

import pytest

from app.core.config import get_settings
from app.core.errors import ConflictError, NotFoundError
from app.modules.audit.service import list_entity_history
from app.modules.auth.models import User
from app.modules.campaigns import service
from app.modules.campaigns.models import Campaign, CampaignStatus
from app.modules.profiles.models import BeneficiaryProfile, ProfileStatus
from app.scripts.create_admin import create_admin

BASE = "/api/v1/campaigns"
TODAY = date(2027, 1, 10)
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 50
PDF = b"%PDF-1.7\n" + b"x" * 50
PRIVATE_PHONE = "0909888777"


@pytest.fixture(autouse=True)
def frozen_today(monkeypatch, tmp_path):
    monkeypatch.setattr(service, "today_vn", lambda: TODAY)
    monkeypatch.setattr(get_settings(), "upload_dir", str(tmp_path))


def _login(client, email, password):
    res = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


@pytest.fixture
def admin(client, db_session):
    create_admin(db_session, "admin@example.com", "Admin12345", "Admin")
    return _login(client, "admin@example.com", "Admin12345")


@pytest.fixture
def user(client):
    client.post("/api/v1/auth/register",
                json={"email": "u@example.com", "password": "matkhau123", "full_name": "U"})
    return _login(client, "u@example.com", "matkhau123")


@pytest.fixture
def make_profile(db_session, admin):
    owner_id = db_session.query(User.id).filter_by(email="admin@example.com").scalar()

    def make(status=ProfileStatus.APPROVED) -> int:
        p = BeneficiaryProfile(owner_id=owner_id, full_name="Người nhận", phone=PRIVATE_PHONE,
                               address="Số 1 ngõ 2", situation="Riêng tư", support_needs="Viện phí",
                               status=status)
        db_session.add(p)
        db_session.flush()
        return p.id

    return make


def _body(profile_id, **kw):
    return {
        "profile_id": profile_id,
        "title": "Giúp bé An chữa bệnh",
        "description": "Bé An cần hỗ trợ chi phí điều trị.",
        "goal_amount": 50_000_000,
        "category": "y-te",
        "region": "Huế",
        "start_date": "2027-01-10",
        "end_date": "2027-02-10",
        "needed_items": [{"name": "Sữa", "unit": "hộp", "quantity": 20}],
        **kw,
    }


def _create(client, admin, profile_id, **kw) -> dict:
    res = client.post(BASE, json=_body(profile_id, **kw), headers=admin)
    assert res.status_code == 201, res.text
    return res.json()


def _published(client, admin, profile_id, **kw) -> dict:
    c = _create(client, admin, profile_id, **kw)
    res = client.post(f"{BASE}/{c['id']}/publish", headers=admin)
    assert res.status_code == 200, res.text
    return res.json()


# --- Tạo ----------------------------------------------------------------------


@pytest.mark.db
def test_create_draft_from_approved_profile(client, admin, make_profile, db_session):
    pid = make_profile()

    c = _create(client, admin, pid)

    assert c["status"] == "draft" and c["profile_id"] == pid
    assert c["raised_amount"] == 0 and c["progress_percent"] == 0
    assert c["needed_items"][0]["name"] == "Sữa"
    assert c["is_accepting_donations"] is False
    assert list_entity_history(db_session, "campaign", c["id"])[0].action == "campaign.create"


@pytest.mark.db
@pytest.mark.parametrize("status", [ProfileStatus.SUBMITTED, ProfileStatus.REJECTED,
                                    ProfileStatus.NEED_MORE_INFO, ProfileStatus.DRAFT])
def test_create_rejects_unapproved_profile(client, admin, make_profile, status):
    """AC-C01."""
    res = client.post(BASE, json=_body(make_profile(status)), headers=admin)
    assert res.status_code == 409
    assert res.json()["error"]["code"] == "profile_not_approved"


@pytest.mark.db
def test_create_unknown_profile(client, admin):
    assert client.post(BASE, json=_body(999_999), headers=admin).status_code == 404


@pytest.mark.db
def test_one_open_campaign_per_profile(client, admin, make_profile):
    pid = make_profile()
    first = _create(client, admin, pid)

    res = client.post(BASE, json=_body(pid), headers=admin)

    assert res.status_code == 409
    assert res.json()["error"] == {
        "code": "campaign_already_open",
        "message": "Hồ sơ đã có chiến dịch đang mở",
        "details": {"campaign_id": first["id"]},
    }


@pytest.mark.db
def test_closed_campaign_frees_profile(client, admin, make_profile):
    pid = make_profile()
    c = _published(client, admin, pid)
    client.post(f"{BASE}/{c['id']}/close", json={"reason": "Đủ tiền"}, headers=admin)

    assert client.post(BASE, json=_body(pid), headers=admin).status_code == 201


@pytest.mark.db
@pytest.mark.parametrize(
    ("override", "field"),
    [
        ({"goal_amount": 0}, "goal_amount"),
        ({"goal_amount": 1.5}, "goal_amount"),
        ({"title": "   "}, "title"),
        ({"end_date": "2027-01-10"}, "end_date"),  # end = start
        ({"needed_items": [{"name": "Gạo", "unit": "kg", "quantity": 1},
                           {"name": "gạo", "unit": "kg", "quantity": 2}]}, "needed_items"),
        ({"needed_items": [{"name": "Gạo", "unit": "kg", "quantity": 0}]}, "needed_items.0.quantity"),
    ],
)
def test_create_validation(client, admin, make_profile, override, field):
    res = client.post(BASE, json=_body(make_profile(), **override), headers=admin)
    assert res.status_code == 422
    assert field in {d["field"] for d in res.json()["error"]["details"]}


@pytest.mark.db
def test_create_end_date_in_past(client, admin, make_profile):
    res = client.post(BASE, json=_body(make_profile(), start_date="2026-12-01",
                                       end_date="2027-01-09"), headers=admin)
    assert res.status_code == 400
    assert res.json()["error"]["code"] == "end_date_in_past"


@pytest.mark.db
def test_admin_only_actions(client, user, admin, make_profile):
    pid = make_profile()
    cid = _create(client, admin, pid)["id"]

    assert client.post(BASE, json=_body(pid), headers=user).status_code == 403
    assert client.post(BASE, json=_body(pid)).status_code == 401
    assert client.patch(f"{BASE}/{cid}", json={"title": "x"}, headers=user).status_code == 403
    assert client.post(f"{BASE}/{cid}/publish", headers=user).status_code == 403
    assert client.post(f"{BASE}/{cid}/close", json={"reason": "x"}, headers=user).status_code == 403
    assert client.get(f"{BASE}/eligible-profiles", headers=user).status_code == 403


# --- Quyền xem & dữ liệu riêng tư ----------------------------------------------


@pytest.mark.db
def test_guest_cannot_see_draft(client, admin, user, make_profile):
    """AC-C02, BR-C03."""
    draft = _create(client, admin, make_profile())
    pub = _published(client, admin, make_profile())

    for headers in ({}, user):
        ids = [c["id"] for c in client.get(BASE, headers=headers).json()["items"]]
        assert ids == [pub["id"]]
        assert client.get(f"{BASE}/{draft['id']}", headers=headers).status_code == 404
        assert client.get(BASE, params={"status": "draft"}, headers=headers).json()["total"] == 0

    admin_ids = {c["id"] for c in client.get(BASE, headers=admin).json()["items"]}
    assert admin_ids == {draft["id"], pub["id"]}


@pytest.mark.db
def test_public_response_has_no_private_data(client, admin, make_profile):
    """BR-C05, FR-CAM-10."""
    c = _published(client, admin, make_profile())

    for res in (client.get(f"{BASE}/{c['id']}"), client.get(BASE)):
        assert PRIVATE_PHONE not in res.text
        assert "profile_id" not in res.text
        assert "Số 1 ngõ 2" not in res.text
    assert "profile_id" in client.get(f"{BASE}/{c['id']}", headers=admin).json()


# --- Công khai / đóng / sửa ----------------------------------------------------


@pytest.mark.db
def test_publish_flow(client, admin, make_profile, db_session):
    c = _published(client, admin, make_profile())

    assert c["status"] == "published" and c["published_at"]
    assert c["is_accepting_donations"] is True
    assert c["days_left"] == 31
    again = client.post(f"{BASE}/{c['id']}/publish", headers=admin)
    assert again.status_code == 409
    assert again.json()["error"]["code"] == "invalid_status_transition"
    actions = [h.action for h in list_entity_history(db_session, "campaign", c["id"])]
    assert actions == ["campaign.create", "campaign.publish"]


@pytest.mark.db
def test_publish_rechecks_profile(client, admin, make_profile, db_session):
    """UC05-E2: hồ sơ bị chuyển khỏi approved sau khi tạo nháp."""
    pid = make_profile()
    c = _create(client, admin, pid)
    db_session.get(BeneficiaryProfile, pid).status = ProfileStatus.REJECTED
    db_session.flush()

    res = client.post(f"{BASE}/{c['id']}/publish", headers=admin)

    assert res.status_code == 409
    assert res.json()["error"]["code"] == "profile_not_approved"


@pytest.mark.db
def test_close_requires_reason_and_published(client, admin, make_profile):
    draft = _create(client, admin, make_profile())
    pub = _published(client, admin, make_profile())

    assert client.post(f"{BASE}/{pub['id']}/close", json={"reason": " "},
                       headers=admin).status_code == 422
    assert client.post(f"{BASE}/{draft['id']}/close", json={"reason": "x"},
                       headers=admin).status_code == 409

    res = client.post(f"{BASE}/{pub['id']}/close", json={"reason": "Đã đủ kinh phí"}, headers=admin)

    body = res.json()
    assert (body["status"], body["closed_reason"]) == ("closed", "Đã đủ kinh phí")
    assert body["is_accepting_donations"] is False and body["days_left"] is None
    # Đóng rồi vẫn xem được (BR-C04)
    assert client.get(f"{BASE}/{pub['id']}").status_code == 200
    assert client.post(f"{BASE}/{pub['id']}/publish", headers=admin).status_code == 409


@pytest.mark.db
def test_update_draft(client, admin, make_profile, db_session):
    c = _create(client, admin, make_profile())

    res = client.patch(f"{BASE}/{c['id']}", headers=admin, json={
        "goal_amount": 80_000_000, "category": "", "end_date": "2027-03-01",
        "needed_items": [{"name": "Gạo", "unit": "kg", "quantity": 100}],
    })

    body = res.json()
    assert res.status_code == 200
    assert body["goal_amount"] == 80_000_000 and body["category"] is None
    assert [i["name"] for i in body["needed_items"]] == ["Gạo"]
    last = list_entity_history(db_session, "campaign", c["id"])[-1]
    assert last.action == "campaign.update"
    assert last.before["goal_amount"] == 50_000_000 and last.after["needed_items"] == ["Gạo"]


@pytest.mark.db
def test_update_rejects_bad_dates_and_nulls(client, admin, make_profile):
    cid = _create(client, admin, make_profile())["id"]

    assert client.patch(f"{BASE}/{cid}", json={"end_date": "2027-01-05"},
                        headers=admin).json()["error"]["code"] == "invalid_dates"
    assert client.patch(f"{BASE}/{cid}", json={"title": None}, headers=admin).status_code == 400


@pytest.mark.db
def test_update_published_only_description_and_featured(client, admin, make_profile):
    """FR-CAM-04: đã công khai không sửa mục tiêu."""
    cid = _published(client, admin, make_profile())["id"]

    res = client.patch(f"{BASE}/{cid}", json={"goal_amount": 1, "description": "Mới"},
                       headers=admin)
    assert res.status_code == 409
    assert res.json()["error"]["details"] == {"fields": ["goal_amount"]}

    ok = client.patch(f"{BASE}/{cid}", json={"description": "Cập nhật", "is_featured": True},
                      headers=admin)
    assert ok.status_code == 200
    assert ok.json()["is_featured"] is True


@pytest.mark.db
def test_closed_campaign_not_editable(client, admin, make_profile):
    cid = _published(client, admin, make_profile())["id"]
    client.post(f"{BASE}/{cid}/close", json={"reason": "x"}, headers=admin)

    res = client.patch(f"{BASE}/{cid}", json={"description": "y"}, headers=admin)

    assert res.json()["error"]["code"] == "campaign_closed"


# --- Hết hạn (QĐ3a) --------------------------------------------------------------


@pytest.mark.db
def test_expired_campaign_is_closed(client, admin, make_profile, monkeypatch, db_session):
    pid = make_profile()
    cid = _published(client, admin, pid, end_date="2027-01-20")["id"]

    monkeypatch.setattr(service, "today_vn", lambda: date(2027, 1, 21))

    body = client.get(f"{BASE}/{cid}").json()
    assert body["status"] == "closed" and body["is_accepting_donations"] is False
    assert client.get(BASE, params={"status": "published"}).json()["total"] == 0
    assert client.get(BASE, params={"status": "closed"}).json()["total"] == 1
    with pytest.raises(ConflictError):
        service.get_campaign_for_donation(db_session, cid)

    # Hồ sơ được tạo chiến dịch mới; chiến dịch cũ được đóng hẳn trong DB
    new = client.post(BASE, json=_body(pid, start_date="2027-01-21", end_date="2027-03-01"),
                      headers=admin)
    assert new.status_code == 201
    old = db_session.get(Campaign, cid)
    assert (old.status, old.closed_reason) == (CampaignStatus.CLOSED, "Hết hạn")
    assert list_entity_history(db_session, "campaign", cid)[-1].action == "campaign.expire"


@pytest.mark.db
def test_last_day_still_accepting(client, admin, make_profile, monkeypatch):
    cid = _published(client, admin, make_profile(), end_date="2027-01-20")["id"]
    monkeypatch.setattr(service, "today_vn", lambda: date(2027, 1, 20))

    body = client.get(f"{BASE}/{cid}").json()

    assert body["status"] == "published" and body["is_accepting_donations"] is True
    assert body["days_left"] == 0


# --- Danh sách: tìm, lọc, sắp xếp, phân trang (AC-C03) ---------------------------


@pytest.fixture
def three(client, admin, make_profile, db_session):
    a = _published(client, admin, make_profile(), title="Xây cầu cho bản Mù", category="ha-tang",
                   region="Lào Cai", goal_amount=100_000_000, end_date="2027-03-01")
    b = _published(client, admin, make_profile(), title="Học bổng 100% cho em", category="giao-duc",
                   region="Huế", goal_amount=10_000_000, end_date="2027-01-15")
    c = _published(client, admin, make_profile(), title="Bếp ăn bệnh viện", category="y-te",
                   region="Huế", goal_amount=20_000_000, end_date="2027-02-01")
    service.add_raised_amount(db_session, a["id"], 10_000_000)  # 10%
    service.add_raised_amount(db_session, b["id"], 15_000_000)  # 150%
    service.add_raised_amount(db_session, c["id"], 10_000_000)  # 50%
    client.patch(f"{BASE}/{c['id']}", json={"is_featured": True}, headers=admin)
    return a["id"], b["id"], c["id"]


def _ids(client, **params):
    return [c["id"] for c in client.get(BASE, params=params).json()["items"]]


@pytest.mark.db
def test_list_search_and_filters(client, three):
    a, b, c = three
    assert _ids(client, q="cầu") == [a]
    assert _ids(client, q="100%") == [b]  # ký tự đặc biệt không phải wildcard
    assert set(_ids(client, region="Huế")) == {b, c}
    assert _ids(client, category="y-te") == [c]
    assert _ids(client, featured=True) == [c]


@pytest.mark.db
def test_list_sorting(client, three):
    a, b, c = three
    assert _ids(client) == [c, b, a]  # mới công khai trước
    assert _ids(client, sort="near_goal") == [b, c, a]
    assert _ids(client, sort="ending_soon") == [b, c, a]


@pytest.mark.db
def test_progress_over_100_percent(client, three):
    """QĐ3b."""
    body = client.get(f"{BASE}/{three[1]}").json()
    assert body["raised_amount"] == 15_000_000
    assert body["progress_percent"] == 150.0


@pytest.mark.db
def test_list_pagination(client, three):
    res = client.get(BASE, params={"page": 2, "page_size": 2}).json()
    assert (res["total"], res["total_pages"], len(res["items"])) == (3, 2, 1)
    assert client.get(BASE, params={"sort": "abc"}).status_code == 422


# --- Hồ sơ đủ điều kiện, ảnh bìa, hàm cho donations ------------------------------


@pytest.mark.db
def test_eligible_profiles(client, admin, make_profile):
    free = make_profile()
    busy = make_profile()
    make_profile(ProfileStatus.SUBMITTED)
    _create(client, admin, busy)

    res = client.get(f"{BASE}/eligible-profiles", headers=admin)

    assert [p["id"] for p in res.json()] == [free]
    assert set(res.json()[0]) == {"id", "full_name", "support_needs"}


@pytest.mark.db
def test_cover_upload_and_public_access(client, admin, make_profile):
    cid = _create(client, admin, make_profile())["id"]
    files = {"file": ("bia.png", PNG, "image/png")}

    assert client.put(f"{BASE}/{cid}/cover", files={"file": ("a.pdf", PDF, "application/pdf")},
                      headers=admin).json()["error"]["code"] == "file_type_not_allowed"
    res = client.put(f"{BASE}/{cid}/cover", files=files, headers=admin)
    assert res.json()["cover_url"] == f"/api/v1/campaigns/{cid}/cover"

    assert client.get(f"{BASE}/{cid}/cover").status_code == 404  # còn nháp
    client.post(f"{BASE}/{cid}/publish", headers=admin)
    img = client.get(f"{BASE}/{cid}/cover")
    assert img.status_code == 200 and img.content == PNG
    assert img.headers["content-type"] == "image/png"


@pytest.mark.db
def test_get_campaign_for_donation(client, admin, make_profile, db_session):
    draft = _create(client, admin, make_profile())
    future = _published(client, admin, make_profile(), start_date="2027-01-15")
    live = _published(client, admin, make_profile())

    with pytest.raises(NotFoundError):
        service.get_campaign_for_donation(db_session, draft["id"])
    with pytest.raises(ConflictError) as exc:
        service.get_campaign_for_donation(db_session, future["id"])
    assert exc.value.code == "campaign_not_accepting"
    assert service.get_campaign_for_donation(db_session, live["id"]).id == live["id"]


@pytest.mark.db
def test_filter_options_only_from_visible_campaigns(client, admin, make_profile, three):
    _create(client, admin, make_profile(), category="bi-mat", region="Nháp")  # nháp → không lộ
    body = client.get(f"{BASE}/filters").json()
    assert body == {"categories": ["giao-duc", "ha-tang", "y-te"], "regions": ["Huế", "Lào Cai"]}


# --- Trang chủ (C08) ------------------------------------------------------------


@pytest.mark.db
def test_home_stats(client, admin, make_profile, three, db_session):
    _create(client, admin, make_profile(), goal_amount=999)  # nháp → không tính
    body = client.get(f"{BASE}/stats").json()
    assert body["total_raised"] == 35_000_000
    assert body["campaigns"] == 3
    assert body["active_campaigns"] == 3
    assert body["items_received"] == 0


@pytest.mark.db
def test_featured_order_and_limit(client, admin, make_profile, three, db_session):
    a, b, c = three  # a 10%, b 150% (đã đạt), c 50% + nổi bật
    ids = [x["id"] for x in client.get(f"{BASE}/featured").json()]
    assert ids == [c, a, b]  # nổi bật trước; chưa đạt trước đã đạt

    for _ in range(6):
        _published(client, admin, make_profile())
    body = client.get(f"{BASE}/featured").json()
    assert len(body) == 6 and body[0]["id"] == c
    assert "profile_id" not in body[0]  # chỉ dữ liệu công khai


@pytest.mark.db
def test_featured_excludes_closed_and_draft(client, admin, make_profile, three):
    a, b, c = three
    client.post(f"{BASE}/{c}/close", json={"reason": "Đủ"}, headers=admin)
    _create(client, admin, make_profile())
    ids = [x["id"] for x in client.get(f"{BASE}/featured").json()]
    assert ids == [a, b]
