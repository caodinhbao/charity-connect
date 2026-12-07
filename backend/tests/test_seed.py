"""B02 – Dữ liệu demo: tạo được trên DB trống, số liệu khớp quy tắc, chạy lại không trùng."""

import pytest
from sqlalchemy import func, select

from app.core.config import get_settings
from app.modules.auth.models import User, UserRole
from app.modules.campaigns import service as campaigns
from app.modules.campaigns.models import Campaign, CampaignStatus
from app.modules.donations.models import Donation, DonationStatus, InKindPledge, InKindStatus
from app.modules.finance.models import Expense, ExpenseStatus
from app.modules.profiles.models import BeneficiaryProfile, ProfileStatus
from app.scripts import seed as seed_mod


@pytest.fixture(autouse=True)
def upload_dir(monkeypatch, tmp_path):
    monkeypatch.setattr(get_settings(), "upload_dir", str(tmp_path))


@pytest.mark.db
def test_seed_creates_consistent_demo_data(db_session):
    assert seed_mod.seed(db_session) is True

    admin = db_session.scalar(select(User).where(User.email == seed_mod.ADMIN_EMAIL))
    assert admin.role == UserRole.ADMIN

    statuses = dict(db_session.execute(
        select(BeneficiaryProfile.status, func.count()).group_by(BeneficiaryProfile.status)
    ).all())
    assert statuses == {
        ProfileStatus.APPROVED: 6, ProfileStatus.SUBMITTED: 1, ProfileStatus.NEED_MORE_INFO: 1,
        ProfileStatus.REJECTED: 1, ProfileStatus.DRAFT: 1,
    }

    # Hồ sơ đã duyệt chưa có chiến dịch đang mở → demo C07 (Minh: chiến dịch đã đóng nên được tạo tiếp)
    names = {p.full_name for p in campaigns.list_eligible_profiles(db_session)}
    assert names == {"Phan Thanh Tùng", "Bùi Quang Minh"}

    camps = {c.title: c for c in db_session.scalars(select(Campaign))}
    assert {c.status for c in camps.values()} == {
        CampaignStatus.PUBLISHED, CampaignStatus.DRAFT, CampaignStatus.CLOSED}
    assert camps["Phẫu thuật tim cho bé Minh"].raised_amount == 87_000_000  # vượt mục tiêu

    # BR-C06: "đã nhận" = tổng giao dịch confirmed (pending/failed không tính)
    for c in camps.values():
        confirmed = db_session.scalar(
            select(func.coalesce(func.sum(Donation.amount), 0))
            .where(Donation.campaign_id == c.id, Donation.status == DonationStatus.CONFIRMED)
        )
        assert c.raised_amount == confirmed, c.title
    assert {d.status for d in db_session.scalars(select(Donation))} == set(DonationStatus)

    # Hiện vật đủ trạng thái; tiến độ món khớp cam kết
    assert {p.status for p in db_session.scalars(select(InKindPledge))} == set(InKindStatus)
    hoa = camps["Viện phí chạy thận cho chị Hoa"]
    milk = next(i for i in hoa.needed_items if i.name == "Sữa dinh dưỡng")
    assert (milk.pledged_quantity, milk.received_quantity) == (36, 20)

    # Khoản chi (D04): có cả công khai / không công khai chứng từ / đã huỷ; không chi vượt thu
    expenses = list(db_session.scalars(select(Expense)))
    assert {x.status for x in expenses} == set(ExpenseStatus)
    assert {x.receipt_public for x in expenses} == {True, False}
    for c in camps.values():
        spent = sum(x.amount for x in expenses
                    if x.campaign_id == c.id and x.status == ExpenseStatus.RECORDED)
        assert spent <= c.raised_amount, c.title

    # Chạy lại → không tạo trùng
    users = db_session.scalar(select(func.count()).select_from(User))
    assert seed_mod.seed(db_session) is False
    assert db_session.scalar(select(func.count()).select_from(User)) == users


def test_pdf_is_valid():
    data = seed_mod._pdf("Chi phí chạy thận (đợt 1)")
    assert data.startswith(b"%PDF-1.4") and data.rstrip().endswith(b"%%EOF")
    assert b"Chi phi chay than dot 1" in data
    # Vị trí xref khai báo khớp thực tế → trình xem PDF mở được
    xref = int(data.rsplit(b"startxref\n", 1)[1].split(b"\n")[0])
    assert data[xref:].startswith(b"xref")


def test_png_is_valid():
    data = seed_mod._png(1, 2, 3)
    assert data.startswith(b"\x89PNG\r\n\x1a\n") and data.endswith(b"IEND\xaeB`\x82")


@pytest.mark.db
def test_seed_campaigns_have_cover_images(db_session):
    seed_mod.seed(db_session)
    camps = {c.title: c for c in db_session.scalars(select(Campaign))}
    assert set(seed_mod.SEED_COVERS) <= set(camps)
    assert all(camps[t].cover_image for t in seed_mod.SEED_COVERS)  # kể cả chiến dịch đã đóng


@pytest.mark.db
def test_attach_missing_covers_for_existing_demo_db(db_session):
    """Bản demo đã seed trước khi có ảnh bìa → lần khởi động sau tự bổ sung (trừ chiến dịch đã đóng)."""
    seed_mod.seed(db_session)
    camps = list(db_session.scalars(select(Campaign).where(Campaign.title.in_(seed_mod.SEED_COVERS))))
    for c in camps:
        c.cover_image = None
    db_session.flush()

    added = seed_mod.attach_missing_covers(db_session)
    open_ones = [c for c in camps if c.status != CampaignStatus.CLOSED]
    assert added == len(open_ones) == 4
    assert all(c.cover_image for c in open_ones)
    assert seed_mod.attach_missing_covers(db_session) == 0  # chạy lại không gắn trùng


def test_cover_assets_are_valid_png():
    for name in seed_mod.SEED_COVERS.values():
        data = (seed_mod.COVER_DIR / name).read_bytes()
        assert data.startswith(b"\x89PNG\r\n\x1a\n"), name
        assert len(data) < 5 * 1024 * 1024, name
