"""Nghiệp vụ chiến dịch (UC05, FR-CAM).

Trạng thái lưu: draft → published → closed (không quay lại – BR-C02).
Trạng thái hiển thị: `published` nhưng đã quá `end_date` → coi là `closed` (QĐ3a), tính
khi đọc, không cần tác vụ định kỳ.

Module khác dùng (donations – D01, D02):
    get_campaign_for_donation(db, campaign_id)   # 404 / 409 campaign_not_accepting
    add_raised_amount(db, campaign_id, amount)   # gọi trong transaction xác nhận giao dịch
    get_needed_item(db, campaign, item_id)       # 400 item_not_in_campaign
    adjust_item_progress(db, item_id, pledged=…, received=…)   # tiến độ hiện vật
    get_item_labels(db, item_ids)                # {id: (tên, đơn vị)}

Module rag (E01–E03) dùng – CHỈ dữ liệu công khai:
    public_index_documents(db)   # văn bản ổn định để lập chỉ mục
    live_facts(db, ids)          # số liệu hiện tại (đã nhận, trạng thái…) lúc trả lời
"""

from datetime import datetime, timezone

from fastapi import UploadFile
from sqlalchemy import and_, case, func, not_, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.clock import today_vn
from app.core.errors import BadRequestError, ConflictError, NotFoundError
from app.core.pagination import Page, PageParams, paginate
from app.core.uploads import delete_file, media_type, read_file, read_upload, save_file
from app.modules.audit.service import record_audit
from app.modules.auth.models import User, UserRole
from app.modules.campaigns.models import Campaign, CampaignNeededItem, CampaignStatus
from app.modules.campaigns.schemas import (
    CampaignAdminOut,
    CampaignCreate,
    CampaignOut,
    CampaignUpdate,
    NeededItemIn,
    SortBy,
)
from app.modules.profiles import service as profiles

ENTITY = "campaign"
UPLOAD_SUBDIR = "campaigns"
COVER_TYPES = {"image/jpeg", "image/png"}
OPEN_STATUSES = (CampaignStatus.DRAFT, CampaignStatus.PUBLISHED)

# Trường được sửa khi đã công khai (FR-CAM-04: không sửa mục tiêu, ngày, hiện vật)
PUBLISHED_EDITABLE = {"description", "is_featured"}

NOT_FOUND = "Không tìm thấy chiến dịch"


# --- Trạng thái hiển thị ------------------------------------------------------


def effective_status(c: Campaign) -> CampaignStatus:
    if c.status == CampaignStatus.PUBLISHED and c.end_date < today_vn():
        return CampaignStatus.CLOSED
    return c.status


def is_accepting_donations(c: Campaign) -> bool:
    """BR-C04, FR-DON-02: chỉ chiến dịch đang công khai, trong thời gian diễn ra."""
    today = today_vn()
    return c.status == CampaignStatus.PUBLISHED and c.start_date <= today <= c.end_date


def _effective_status_filter(status: CampaignStatus):
    """Điều kiện SQL tương ứng `effective_status` (để lọc danh sách)."""
    expired = Campaign.end_date < today_vn()
    if status == CampaignStatus.PUBLISHED:
        return and_(Campaign.status == CampaignStatus.PUBLISHED, not_(expired))
    if status == CampaignStatus.CLOSED:
        return or_(
            Campaign.status == CampaignStatus.CLOSED,
            and_(Campaign.status == CampaignStatus.PUBLISHED, expired),
        )
    return Campaign.status == CampaignStatus.DRAFT


def to_out(c: Campaign, *, admin: bool = False) -> CampaignOut:
    status = effective_status(c)
    data = {
        "id": c.id,
        "title": c.title,
        "description": c.description,
        "category": c.category,
        "region": c.region,
        "goal_amount": c.goal_amount,
        "raised_amount": c.raised_amount,
        "progress_percent": round(c.raised_amount * 100 / c.goal_amount, 1),
        "start_date": c.start_date,
        "end_date": c.end_date,
        "days_left": (
            max((c.end_date - today_vn()).days, 0) if status != CampaignStatus.CLOSED else None
        ),
        "status": status,
        "is_accepting_donations": is_accepting_donations(c),
        "is_featured": c.is_featured,
        "cover_url": f"/api/v1/campaigns/{c.id}/cover" if c.cover_image else None,
        "needed_items": c.needed_items,
        "published_at": c.published_at,
        "closed_at": c.closed_at,
        "closed_reason": c.closed_reason,
    }
    if not admin:
        return CampaignOut.model_validate(data)
    return CampaignAdminOut.model_validate(
        data
        | {
            "profile_id": c.profile_id,
            "stored_status": c.status,
            "created_by": c.created_by,
            "created_at": c.created_at,
            "updated_at": c.updated_at,
        }
    )


# --- Đọc ----------------------------------------------------------------------


def _is_admin(user: User | None) -> bool:
    return user is not None and user.role == UserRole.ADMIN


def get_visible(db: Session, campaign_id: int, user: User | None) -> Campaign:
    """BR-C03: `draft` chỉ Admin thấy; người khác nhận 404."""
    c = db.get(Campaign, campaign_id)
    if c is None or (c.status == CampaignStatus.DRAFT and not _is_admin(user)):
        raise NotFoundError(NOT_FOUND)
    return c


def list_campaigns(
    db: Session,
    user: User | None,
    params: PageParams,
    *,
    q: str | None = None,
    category: str | None = None,
    region: str | None = None,
    status: CampaignStatus | None = None,
    featured: bool | None = None,
    sort: SortBy = SortBy.NEWEST,
) -> Page:
    stmt = select(Campaign)

    if not _is_admin(user):
        stmt = stmt.where(Campaign.status != CampaignStatus.DRAFT)
        if status == CampaignStatus.DRAFT:
            stmt = stmt.where(False)  # khách lọc draft → rỗng, không báo lỗi
    if status:
        stmt = stmt.where(_effective_status_filter(status))
    if q and q.strip():
        stmt = stmt.where(Campaign.title.icontains(q.strip(), autoescape=True))
    if category:
        stmt = stmt.where(Campaign.category == category)
    if region:
        stmt = stmt.where(Campaign.region == region)
    if featured is not None:
        stmt = stmt.where(Campaign.is_featured.is_(featured))

    if sort == SortBy.ENDING_SOON:
        # Chiến dịch còn hạn trước, hạn gần nhất lên đầu; đã hết hạn xuống cuối
        expired = case((Campaign.end_date < today_vn(), 1), else_=0)
        order = (expired, Campaign.end_date.asc(), Campaign.id.desc())
    elif sort == SortBy.NEAR_GOAL:
        ratio = Campaign.raised_amount * 1.0 / Campaign.goal_amount
        order = (ratio.desc(), Campaign.id.desc())
    else:
        order = (func.coalesce(Campaign.published_at, Campaign.created_at).desc(), Campaign.id.desc())

    page = paginate(db, stmt.order_by(*order), params)
    admin = _is_admin(user)
    model = CampaignAdminOut if admin else CampaignOut
    return Page[model](
        **page.model_dump(exclude={"items"}),
        items=[to_out(c, admin=admin) for c in page.items],
    )


FEATURED_LIMIT = 6


def _accepting_filter():
    today = today_vn()
    return and_(
        Campaign.status == CampaignStatus.PUBLISHED,
        Campaign.start_date <= today,
        Campaign.end_date >= today,
    )


def home_stats(db: Session) -> dict[str, int]:
    """S-C01: số liệu tổng. Không tính bản nháp; tiền chỉ gồm giao dịch đã xác nhận."""
    visible = Campaign.status != CampaignStatus.DRAFT
    total, count = db.execute(
        select(func.coalesce(func.sum(Campaign.raised_amount), 0), func.count()).where(visible)
    ).one()
    active = db.scalar(select(func.count()).select_from(Campaign).where(_accepting_filter()))
    items = db.scalar(
        select(func.coalesce(func.sum(CampaignNeededItem.received_quantity), 0))
        .join(Campaign, Campaign.id == CampaignNeededItem.campaign_id)
        .where(visible)
    )
    return {
        "total_raised": int(total),
        "campaigns": count,
        "active_campaigns": active,
        "items_received": int(items),
    }


def featured_campaigns(db: Session) -> list[CampaignOut]:
    """FR-CAM-09: tối đa 6 chiến dịch đang nhận quyên góp – Admin đánh dấu nổi bật trước,
    sau đó tới chiến dịch gần đạt mục tiêu nhất (chưa đạt xếp trước đã vượt)."""
    ratio = Campaign.raised_amount * 1.0 / Campaign.goal_amount
    reached = case((Campaign.raised_amount >= Campaign.goal_amount, 1), else_=0)
    rows = db.scalars(
        select(Campaign)
        .where(_accepting_filter())
        .order_by(Campaign.is_featured.desc(), reached, ratio.desc(), Campaign.id.desc())
        .limit(FEATURED_LIMIT)
    )
    return [to_out(c) for c in rows]


def filter_options(db: Session) -> dict[str, list[str]]:
    """Danh mục / khu vực của các chiến dịch khách xem được (không gồm nháp)."""
    visible = Campaign.status != CampaignStatus.DRAFT

    def distinct(col) -> list[str]:
        rows = db.scalars(select(col).where(visible, col.is_not(None)).distinct().order_by(col))
        return list(rows)

    return {"categories": distinct(Campaign.category), "regions": distinct(Campaign.region)}


def list_eligible_profiles(db: Session):
    """Hồ sơ `approved` chưa có chiến dịch đang mở (UC05 bước 2)."""
    busy = set(
        db.scalars(select(Campaign.profile_id).where(Campaign.status.in_(OPEN_STATUSES)))
    )
    return profiles.list_approved(db, exclude_ids=busy)


# --- Ghi (Admin) --------------------------------------------------------------


def _lock(db: Session, campaign_id: int) -> Campaign:
    c = db.scalars(
        select(Campaign).where(Campaign.id == campaign_id).with_for_update()
    ).one_or_none()
    if c is None:
        raise NotFoundError(NOT_FOUND)
    return c


def _audit(db, admin: User, c: Campaign, action: str, ip: str | None, **kw) -> None:
    record_audit(
        db, actor_id=admin.id, action=action, entity_type=ENTITY, entity_id=c.id,
        ip_address=ip, **kw,
    )


def _items(items: list[NeededItemIn]) -> list[CampaignNeededItem]:
    return [CampaignNeededItem(**i.model_dump()) for i in items]


def _ensure_not_past(end_date) -> None:
    if end_date < today_vn():
        raise BadRequestError(
            "Ngày kết thúc đã qua", code="end_date_in_past", details={"field": "end_date"}
        )


def _close_expired_open_campaign(db: Session, profile_id: int) -> None:
    """Chiến dịch đã hết hạn nhưng còn lưu `published` không được chặn hồ sơ tạo chiến dịch mới."""
    for c in db.scalars(
        select(Campaign)
        .where(
            Campaign.profile_id == profile_id,
            Campaign.status == CampaignStatus.PUBLISHED,
            Campaign.end_date < today_vn(),
        )
        .with_for_update()
    ):
        c.status = CampaignStatus.CLOSED
        c.closed_at = datetime.now(timezone.utc)
        c.closed_reason = "Hết hạn"
        record_audit(
            db, actor_id=None, action="campaign.expire", entity_type=ENTITY, entity_id=c.id,
            before={"status": "published"}, after={"status": "closed"},
        )


def _ensure_no_open_campaign(db: Session, profile_id: int, exclude_id: int | None = None) -> None:
    _close_expired_open_campaign(db, profile_id)
    stmt = select(Campaign.id).where(
        Campaign.profile_id == profile_id, Campaign.status.in_(OPEN_STATUSES)
    )
    if exclude_id:
        stmt = stmt.where(Campaign.id != exclude_id)
    existing = db.scalars(stmt).first()
    if existing:
        raise ConflictError(
            "Hồ sơ đã có chiến dịch đang mở",
            code="campaign_already_open",
            details={"campaign_id": existing},
        )


def create_campaign(db: Session, admin: User, data: CampaignCreate, ip: str | None) -> Campaign:
    profiles.get_approved_profile(db, data.profile_id)  # 404 / 409 profile_not_approved
    _ensure_not_past(data.end_date)
    _ensure_no_open_campaign(db, data.profile_id)

    c = Campaign(
        **data.model_dump(exclude={"needed_items"}),
        needed_items=_items(data.needed_items),
        created_by=admin.id,
        status=CampaignStatus.DRAFT,
    )
    db.add(c)
    try:
        db.flush()
    except IntegrityError:
        # Hai Admin tạo cùng lúc cho một hồ sơ → index uq_campaigns_open_profile chặn
        db.rollback()
        raise ConflictError("Hồ sơ đã có chiến dịch đang mở", code="campaign_already_open")
    _audit(db, admin, c, "campaign.create", ip,
           after={"status": "draft", "profile_id": c.profile_id, "title": c.title,
                  "goal_amount": c.goal_amount})
    db.commit()
    return c


def update_campaign(
    db: Session, campaign_id: int, admin: User, data: CampaignUpdate, ip: str | None
) -> Campaign:
    c = _lock(db, campaign_id)
    changes = data.model_dump(exclude_unset=True)
    for key in ("title", "description", "goal_amount", "start_date", "end_date"):
        if key in changes and changes[key] is None:
            raise BadRequestError("Trường này không được để trống", details={"field": key})

    if c.status == CampaignStatus.CLOSED:
        raise ConflictError("Chiến dịch đã đóng, không thể sửa", code="campaign_closed")
    if c.status == CampaignStatus.PUBLISHED and (locked := set(changes) - PUBLISHED_EDITABLE):
        raise ConflictError(
            "Chiến dịch đã công khai chỉ được sửa mô tả và đánh dấu nổi bật",
            code="campaign_field_locked",
            details={"fields": sorted(locked)},
        )

    start = changes.get("start_date", c.start_date)
    end = changes.get("end_date", c.end_date)
    if end <= start:
        raise BadRequestError("Ngày kết thúc phải sau ngày bắt đầu", code="invalid_dates",
                              details={"field": "end_date"})
    if "end_date" in changes:
        _ensure_not_past(end)

    before, after = {}, {}
    items = changes.pop("needed_items", None)
    for key, value in changes.items():
        if getattr(c, key) != value:
            before[key], after[key] = getattr(c, key), value
            setattr(c, key, value)
    if items is not None:
        before["needed_items"] = [i.name for i in c.needed_items]
        c.needed_items = _items(data.needed_items)
        after["needed_items"] = [i.name for i in c.needed_items]

    if after:
        db.flush()
        _audit(db, admin, c, "campaign.update", ip, before=before, after=after)
    db.commit()
    return c


def publish_campaign(db: Session, campaign_id: int, admin: User, ip: str | None) -> Campaign:
    c = _lock(db, campaign_id)
    if c.status != CampaignStatus.DRAFT:
        raise ConflictError(
            "Chỉ công khai được chiến dịch nháp",
            code="invalid_status_transition",
            details={"status": c.status.value},
        )
    profiles.get_approved_profile(db, c.profile_id)  # UC05-E2: hồ sơ không còn hợp lệ
    _ensure_not_past(c.end_date)

    c.status = CampaignStatus.PUBLISHED
    c.published_at = datetime.now(timezone.utc)
    _audit(db, admin, c, "campaign.publish", ip,
           before={"status": "draft"}, after={"status": "published"})
    db.commit()
    return c


def close_campaign(
    db: Session, campaign_id: int, admin: User, reason: str, ip: str | None
) -> Campaign:
    c = _lock(db, campaign_id)
    if c.status != CampaignStatus.PUBLISHED:
        raise ConflictError(
            "Chỉ đóng được chiến dịch đang công khai",
            code="invalid_status_transition",
            details={"status": c.status.value},
        )
    c.status = CampaignStatus.CLOSED
    c.closed_at = datetime.now(timezone.utc)
    c.closed_reason = reason
    _audit(db, admin, c, "campaign.close", ip,
           before={"status": "published"}, after={"status": "closed", "reason": reason})
    db.commit()
    return c


# --- Ảnh bìa ------------------------------------------------------------------


def set_cover(
    db: Session, campaign_id: int, admin: User, file: UploadFile, ip: str | None
) -> Campaign:
    c = _lock(db, campaign_id)
    if c.status == CampaignStatus.CLOSED:
        raise ConflictError("Chiến dịch đã đóng, không thể sửa", code="campaign_closed")

    upload = read_upload(file)
    if upload.content_type not in COVER_TYPES:
        raise BadRequestError("Ảnh bìa chỉ nhận JPG, PNG", code="file_type_not_allowed")

    stored = save_file(UPLOAD_SUBDIR, upload)
    old = c.cover_image
    try:
        c.cover_image = stored
        _audit(db, admin, c, "campaign.set_cover", ip, after={"size_bytes": upload.size})
        db.commit()
    except Exception:
        db.rollback()
        delete_file(stored)
        raise
    if old:
        delete_file(old)
    return c


def get_cover(db: Session, campaign_id: int, user: User | None):
    c = get_visible(db, campaign_id, user)
    data = read_file(c.cover_image) if c.cover_image else None
    if data is None:
        raise NotFoundError("Chiến dịch chưa có ảnh bìa")
    return data, media_type(c.cover_image)


# --- Cho module donations -----------------------------------------------------


def get_campaign_for_donation(db: Session, campaign_id: int) -> Campaign:
    c = db.get(Campaign, campaign_id)
    if c is None or c.status == CampaignStatus.DRAFT:
        raise NotFoundError(NOT_FOUND)
    if not is_accepting_donations(c):
        raise ConflictError(
            "Chiến dịch không nhận quyên góp (chưa bắt đầu hoặc đã đóng)",
            code="campaign_not_accepting",
            details={"status": effective_status(c).value},
        )
    return c


def get_titles(db: Session, campaign_ids: set[int]) -> dict[int, str]:
    if not campaign_ids:
        return {}
    rows = db.execute(select(Campaign.id, Campaign.title).where(Campaign.id.in_(campaign_ids)))
    return {cid: title for cid, title in rows}


def lock_public(db: Session, campaign_id: int) -> Campaign:
    """Cho module finance: khoá dòng chiến dịch đã công khai (published/closed) để các khoản chi
    ghi đồng thời không cùng vượt số dư. Nháp/không tồn tại → 404."""
    c = _lock(db, campaign_id)
    if c.status == CampaignStatus.DRAFT:
        raise NotFoundError(NOT_FOUND)
    return c


def public_ids(db: Session, campaign_ids: set[int] | None = None) -> list[int]:
    """Id các chiến dịch đã công khai (published/closed), mới nhất trước."""
    stmt = select(Campaign.id).where(Campaign.status != CampaignStatus.DRAFT)
    if campaign_ids is not None:
        stmt = stmt.where(Campaign.id.in_(campaign_ids))
    return list(db.scalars(stmt.order_by(Campaign.id.desc())))


def public_outs(db: Session, campaign_ids: list[int]) -> dict[int, CampaignOut]:
    """{id: CampaignOut} cho chiến dịch đã công khai trong danh sách (bỏ qua nháp)."""
    if not campaign_ids:
        return {}
    rows = db.scalars(
        select(Campaign).where(Campaign.id.in_(campaign_ids), Campaign.status != CampaignStatus.DRAFT)
    )
    return {c.id: to_out(c) for c in rows}


def add_raised_amount(db: Session, campaign_id: int, amount: int) -> None:
    """Cộng tiền đã xác nhận – một câu UPDATE nguyên tử, không commit (gọi trong transaction
    xác nhận giao dịch của module donations)."""
    if amount <= 0:
        raise ValueError("amount phải > 0")
    db.execute(
        update(Campaign)
        .where(Campaign.id == campaign_id)
        .values(raised_amount=Campaign.raised_amount + amount)
    )


# --- Hiện vật (D02) -------------------------------------------------------------


def get_needed_item(db: Session, campaign: Campaign, item_id: int) -> CampaignNeededItem:
    item = db.get(CampaignNeededItem, item_id)
    if item is None or item.campaign_id != campaign.id:
        raise BadRequestError(
            "Hiện vật không thuộc danh sách chiến dịch cần", code="item_not_in_campaign"
        )
    return item


def adjust_item_progress(db: Session, item_id: int, *, pledged: int = 0, received: int = 0) -> None:
    """Cộng/trừ tiến độ hiện vật bằng một câu UPDATE nguyên tử, không commit.
    CHECK ở DB chặn số âm nếu gọi sai."""
    if pledged or received:
        db.execute(
            update(CampaignNeededItem)
            .where(CampaignNeededItem.id == item_id)
            .values(
                pledged_quantity=CampaignNeededItem.pledged_quantity + pledged,
                received_quantity=CampaignNeededItem.received_quantity + received,
            )
        )


def get_item_labels(db: Session, item_ids: set[int]) -> dict[int, tuple[str, str]]:
    if not item_ids:
        return {}
    rows = db.execute(
        select(CampaignNeededItem.id, CampaignNeededItem.name, CampaignNeededItem.unit).where(
            CampaignNeededItem.id.in_(item_ids)
        )
    )
    return {i: (name, unit) for i, name, unit in rows}


# --- Cho module rag (chatbot) – chỉ dữ liệu công khai (BR-R01, BR-C05) ----------------


def _vnd(n: int) -> str:
    return f"{n:,}".replace(",", ".") + " đồng"


def public_index_documents(db: Session) -> list[dict]:
    """Chiến dịch đã công khai (published/closed): phần nội dung ít thay đổi để lập chỉ mục.
    Số tiền đã nhận thay đổi liên tục → không đưa vào đây, lấy trực tiếp qua `live_facts`."""
    rows = db.scalars(
        select(Campaign).where(Campaign.status != CampaignStatus.DRAFT).order_by(Campaign.id)
    )
    docs = []
    for c in rows:
        lines = [f"Chiến dịch: {c.title}"]
        if c.category:
            lines.append(f"Danh mục: {c.category}")
        if c.region:
            lines.append(f"Khu vực: {c.region}")
        lines.append(f"Mục tiêu gây quỹ: {_vnd(c.goal_amount)}")
        lines.append(f"Thời gian: từ {c.start_date:%d/%m/%Y} đến {c.end_date:%d/%m/%Y}")
        if c.needed_items:
            items = "; ".join(f"{i.name} ({i.quantity} {i.unit})" for i in c.needed_items)
            lines.append(f"Hiện vật cần: {items}")
        lines.append("")
        lines.append(c.description)
        docs.append({"id": c.id, "title": c.title, "text": "\n".join(lines)})
    return docs


def live_facts(db: Session, campaign_ids: set[int]) -> dict[int, str]:
    """Số liệu hiện tại của chiến dịch công khai; nháp/không tồn tại → không có trong kết quả
    (rag dùng để lọc lại nguồn – chiến dịch vừa bị ẩn sẽ không được trích)."""
    if not campaign_ids:
        return {}
    rows = db.scalars(
        select(Campaign).where(Campaign.id.in_(campaign_ids), Campaign.status != CampaignStatus.DRAFT)
    )
    out = {}
    for c in rows:
        o = to_out(c)
        status = "đang nhận quyên góp" if o.is_accepting_donations else (
            "đã kết thúc" if o.status == CampaignStatus.CLOSED else "chưa bắt đầu"
        )
        parts = [
            f"Trạng thái: {status}",
            f"Đã nhận (giao dịch đã xác nhận): {_vnd(o.raised_amount)} / mục tiêu {_vnd(o.goal_amount)}"
            f" ({o.progress_percent:g}%)",
        ]
        if o.days_left is not None:
            parts.append(f"Còn {o.days_left} ngày")
        for i in o.needed_items:
            parts.append(
                f"Hiện vật {i.name}: cần {i.quantity} {i.unit}, đã cam kết {i.pledged_quantity},"
                f" đã nhận {i.received_quantity}, còn thiếu {i.remaining_quantity}"
            )
        out[c.id] = "; ".join(parts)
    return out
