"""Quyên góp hiện vật (UC07, FR-INK).

Trạng thái (BR-D07):
    pledged ──(Admin tiếp nhận, nhập số thực nhận)──▶ received ──(Admin bàn giao + minh chứng)──▶ delivered
       └──(nhà hảo tâm huỷ / Admin huỷ khi quá hạn)──▶ cancelled

Tiến độ trên món hiện vật của chiến dịch (BR-D08) cập nhật cùng transaction:
    cam kết  → pledged_quantity  += số cam kết
    huỷ      → pledged_quantity  -= số cam kết
    tiếp nhận → received_quantity += số thực nhận
Mọi lần đổi trạng thái đều ghi audit log (FR-AUD-01). DB có trigger chặn chuyển sai thứ tự.
"""

from datetime import datetime, timezone

from fastapi import UploadFile
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.clock import today_vn
from app.core.config import get_settings
from app.core.errors import BadRequestError, ConflictError, NotFoundError
from app.core.pagination import Page, PageParams, paginate
from app.core.uploads import delete_file, media_type, read_file, read_upload, save_file
from app.modules.audit.service import record_audit
from app.modules.auth import service as auth_service
from app.modules.auth.models import User, UserRole
from app.modules.campaigns import service as campaigns
from app.modules.donations.in_kind_schemas import (
    AdminPledgeOut,
    PledgeCreate,
    PledgeOut,
    ReceiveIn,
)
from app.modules.donations.models import DeliveryMethod, InKindPledge, InKindStatus

ENTITY = "in_kind_pledge"
UPLOAD_SUBDIR = "in_kind"
NOT_FOUND = "Không tìm thấy cam kết hiện vật"


# --- Chuyển đổi sang response ---------------------------------------------------


def instructions(p: InKindPledge) -> str | None:
    """UC07 bước 4 – hướng dẫn gửi hàng, chỉ khi còn chờ gửi."""
    if p.status != InKindStatus.PLEDGED:
        return None
    place = get_settings().in_kind_dropoff_address
    when = p.expected_date.strftime("%d/%m/%Y")
    if p.delivery_method == DeliveryMethod.DROP_OFF:
        return f"Vui lòng mang hiện vật đến {place} vào ngày {when}, báo mã cam kết #{p.id}."
    return f"Vui lòng gửi hiện vật về {place} trước ngày {when}, ghi mã cam kết #{p.id} ngoài gói hàng."


def is_overdue(p: InKindPledge) -> bool:
    return p.status == InKindStatus.PLEDGED and p.expected_date < today_vn()


def _labels(db: Session, pledges: list[InKindPledge]):
    items = campaigns.get_item_labels(db, {p.item_id for p in pledges})
    titles = campaigns.get_titles(db, {p.campaign_id for p in pledges})
    return items, titles


def _base(p: InKindPledge, items, titles) -> dict:
    name, unit = items.get(p.item_id, (None, None))
    return PledgeOut.model_validate(p).model_dump() | {
        "item_name": name,
        "item_unit": unit,
        "campaign_title": titles.get(p.campaign_id),
        "has_delivery_proof": p.delivery_proof is not None,
        "instructions": instructions(p),
    }


def to_out(db: Session, p: InKindPledge) -> PledgeOut:
    return PledgeOut(**_base(p, *_labels(db, [p])))


def to_admin_out(db: Session, p: InKindPledge) -> AdminPledgeOut:
    names = auth_service.get_full_names(db, {p.donor_id})
    return _admin_out(p, *_labels(db, [p]), names)


def _admin_out(p: InKindPledge, items, titles, names) -> AdminPledgeOut:
    return AdminPledgeOut(
        **_base(p, items, titles),
        donor_id=p.donor_id,
        donor_name=names.get(p.donor_id),
        is_overdue=is_overdue(p),
        updated_at=p.updated_at,
    )


# --- Helpers --------------------------------------------------------------------


def _lock(db: Session, pledge_id: int) -> InKindPledge:
    p = db.scalars(
        select(InKindPledge).where(InKindPledge.id == pledge_id).with_for_update()
    ).one_or_none()
    if p is None:
        raise NotFoundError(NOT_FOUND)
    return p


def _require_status(p: InKindPledge, expected: InKindStatus, target: InKindStatus) -> None:
    """UC07-E2: chuyển sai thứ tự → 409."""
    if p.status != expected:
        raise ConflictError(
            f"Không thể chuyển cam kết từ '{p.status.value}' sang '{target.value}'",
            code="invalid_status_transition",
            details={"from": p.status.value, "to": target.value},
        )


def _audit(db, actor: User, p: InKindPledge, action: str, ip, before: dict, after: dict) -> None:
    record_audit(
        db, actor_id=actor.id, action=action, entity_type=ENTITY, entity_id=p.id,
        before=before, after=after, ip_address=ip,
    )


# Quy ước khi chuyển trạng thái: đọc mọi giá trị cần (vd. admin.id – có thể kích hoạt truy vấn
# và autoflush) TRƯỚC, gán trạng thái SAU CÙNG. Nếu trạng thái cuối (delivered/cancelled) bị ghi
# xuống DB trước, các cột còn lại sẽ bị trigger chặn ("đã delivered: không được sửa").


def _now() -> datetime:
    return datetime.now(timezone.utc)


# --- Nhà hảo tâm ----------------------------------------------------------------


def create_pledge(db: Session, user: User, data: PledgeCreate, ip: str | None) -> InKindPledge:
    """UC07 bước 3–4. Chiến dịch phải đang nhận quyên góp (UC07-E4)."""
    campaign = campaigns.get_campaign_for_donation(db, data.campaign_id)
    item = campaigns.get_needed_item(db, campaign, data.item_id)

    today = today_vn()
    if not today <= data.expected_date <= campaign.end_date:
        raise BadRequestError(
            "Ngày dự kiến phải từ hôm nay đến ngày kết thúc chiến dịch",
            code="invalid_expected_date",
            details={"min": today.isoformat(), "max": campaign.end_date.isoformat()},
        )

    p = InKindPledge(
        campaign_id=campaign.id,
        item_id=item.id,
        donor_id=user.id,
        quantity=data.quantity,
        delivery_method=data.delivery_method,
        expected_date=data.expected_date,
        note=data.note,
        status=InKindStatus.PLEDGED,
    )
    db.add(p)
    db.flush()
    campaigns.adjust_item_progress(db, item.id, pledged=p.quantity)
    _audit(db, user, p, "in_kind.pledge", ip, before={},
           after={"status": "pledged", "item_id": item.id, "quantity": p.quantity})
    db.commit()
    db.refresh(p)
    return p


def cancel_by_donor(
    db: Session, user: User, pledge_id: int, reason: str | None, ip: str | None
) -> InKindPledge:
    """UC07-A1: huỷ khi còn `pledged`."""
    p = _lock(db, pledge_id)
    if p.donor_id != user.id:
        raise NotFoundError(NOT_FOUND)
    return _cancel(db, user, p, reason, ip, "in_kind.cancel")


def cancel_overdue(
    db: Session, admin: User, pledge_id: int, reason: str, ip: str | None
) -> InKindPledge:
    """UC07-A2: Admin huỷ cam kết đã quá ngày dự kiến mà chưa nhận được hàng, bắt buộc lý do."""
    p = _lock(db, pledge_id)
    _require_status(p, InKindStatus.PLEDGED, InKindStatus.CANCELLED)
    if not is_overdue(p):
        raise ConflictError(
            "Chỉ huỷ được cam kết đã quá ngày dự kiến",
            code="pledge_not_overdue",
            details={"expected_date": p.expected_date.isoformat()},
        )
    return _cancel(db, admin, p, reason, ip, "in_kind.admin_cancel")


def _cancel(db, actor: User, p: InKindPledge, reason, ip, action: str) -> InKindPledge:
    _require_status(p, InKindStatus.PLEDGED, InKindStatus.CANCELLED)
    actor_id = actor.id  # đọc trước khi sửa p (xem quy ước ở _now)
    p.cancelled_at, p.cancelled_by, p.cancel_reason = _now(), actor_id, reason
    p.status = InKindStatus.CANCELLED
    campaigns.adjust_item_progress(db, p.item_id, pledged=-p.quantity)
    _audit(db, actor, p, action, ip, before={"status": "pledged"},
           after={"status": "cancelled", "reason": reason})
    db.commit()
    db.refresh(p)
    return p


# --- Admin ----------------------------------------------------------------------


def receive(db: Session, admin: User, pledge_id: int, data: ReceiveIn, ip: str | None) -> InKindPledge:
    """UC07 bước 5–6. Lưu cả số cam kết và số thực nhận (BR-D09)."""
    p = _lock(db, pledge_id)
    _require_status(p, InKindStatus.PLEDGED, InKindStatus.RECEIVED)
    admin_id = admin.id
    p.received_quantity, p.received_note = data.received_quantity, data.note
    p.received_at, p.received_by = _now(), admin_id
    p.status = InKindStatus.RECEIVED
    campaigns.adjust_item_progress(db, p.item_id, received=data.received_quantity)
    _audit(db, admin, p, "in_kind.receive", ip,
           before={"status": "pledged", "quantity": p.quantity},
           after={"status": "received", "received_quantity": data.received_quantity})
    db.commit()
    db.refresh(p)
    return p


def deliver(
    db: Session, admin: User, pledge_id: int, file: UploadFile | None, note: str | None,
    ip: str | None,
) -> InKindPledge:
    """UC07 bước 7–8. Bắt buộc minh chứng bàn giao: ảnh hoặc biên bản PDF (BR-D10, UC07-E3)."""
    p = _lock(db, pledge_id)
    _require_status(p, InKindStatus.RECEIVED, InKindStatus.DELIVERED)
    if file is None:
        raise BadRequestError("Cần tải lên ảnh hoặc biên bản bàn giao", code="proof_required")
    upload = read_upload(file)  # JPG/PNG/PDF, giới hạn dung lượng

    stored = save_file(UPLOAD_SUBDIR, upload)
    try:
        admin_id = admin.id
        p.delivery_proof, p.delivery_proof_name = stored, upload.original_name
        p.delivery_note = (note or "").strip()[:500] or None
        p.delivered_at, p.delivered_by = _now(), admin_id
        p.status = InKindStatus.DELIVERED
        _audit(db, admin, p, "in_kind.deliver", ip, before={"status": "received"},
               after={"status": "delivered", "proof_size_bytes": upload.size})
        db.commit()
    except Exception:
        db.rollback()
        delete_file(stored)
        raise
    db.refresh(p)
    return p


# --- Đọc ------------------------------------------------------------------------


def _can_view(p: InKindPledge, user: User) -> bool:
    return p.donor_id == user.id or user.role == UserRole.ADMIN


def get_for_view(db: Session, pledge_id: int, user: User) -> InKindPledge:
    """Người cam kết hoặc Admin; người khác → 404."""
    p = db.get(InKindPledge, pledge_id)
    if p is None or not _can_view(p, user):
        raise NotFoundError(NOT_FOUND)
    return p


def get_proof(db: Session, pledge_id: int, user: User) -> tuple[bytes, str, str]:
    """Minh chứng bàn giao: chỉ người cam kết và Admin (có thể chứa ảnh người nhận).
    Trả (nội dung, tên file, content type)."""
    p = get_for_view(db, pledge_id, user)
    data = read_file(p.delivery_proof) if p.delivery_proof else None
    if data is None:
        raise NotFoundError("Chưa có minh chứng bàn giao", code="file_missing")
    return data, p.delivery_proof_name or "minh-chung", media_type(p.delivery_proof)


def list_mine(db: Session, user: User, params: PageParams) -> Page[PledgeOut]:
    stmt = (
        select(InKindPledge)
        .where(InKindPledge.donor_id == user.id)
        .order_by(InKindPledge.id.desc())
    )
    page = paginate(db, stmt, params)
    items, titles = _labels(db, page.items)
    return Page[PledgeOut](
        **page.model_dump(exclude={"items"}),
        items=[PledgeOut(**_base(p, items, titles)) for p in page.items],
    )


def list_all(
    db: Session,
    params: PageParams,
    *,
    campaign_id: int | None = None,
    item_id: int | None = None,
    status: InKindStatus | None = None,
    overdue: bool | None = None,
) -> Page[AdminPledgeOut]:
    """S-D07 – Admin quản lý hiện vật, lọc theo chiến dịch / món / trạng thái / quá hạn."""
    stmt = select(InKindPledge)
    if campaign_id:
        stmt = stmt.where(InKindPledge.campaign_id == campaign_id)
    if item_id:
        stmt = stmt.where(InKindPledge.item_id == item_id)
    if status:
        stmt = stmt.where(InKindPledge.status == status)
    if overdue is not None:
        cond = (InKindPledge.status == InKindStatus.PLEDGED) & (
            InKindPledge.expected_date < today_vn()
        )
        stmt = stmt.where(cond if overdue else ~cond)
    page = paginate(db, stmt.order_by(InKindPledge.id.desc()), params)
    items, titles = _labels(db, page.items)
    names = auth_service.get_full_names(db, {p.donor_id for p in page.items})
    return Page[AdminPledgeOut](
        **page.model_dump(exclude={"items"}),
        items=[_admin_out(p, items, titles, names) for p in page.items],
    )
