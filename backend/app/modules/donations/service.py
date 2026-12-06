"""Quyên góp tiền (UC06, FR-DON).

Luồng:
1. `create_donation` – tạo giao dịch `pending` (idempotency theo người + key), trả `payment_url`.
2. Người dùng thanh toán trên sandbox (`sandbox.py`).
3. Cổng thanh toán gửi callback có chữ ký → `handle_callback`:
   kiểm chữ ký → khoá giao dịch → kiểm số tiền → `confirmed` + cộng `raised_amount`
   **cùng một transaction** (NFR-DAT-02), hoặc `failed`. Callback trùng không làm gì thêm.
"""

import json
import logging
import secrets
from dataclasses import dataclass
from datetime import datetime, timezone

from pydantic import ValidationError
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.errors import (
    AppError,
    BadRequestError,
    ConflictError,
    NotFoundError,
    UnauthorizedError,
)
from app.core.pagination import Page, PageParams, paginate
from app.modules.audit.service import record_audit
from app.modules.auth import service as auth_service
from app.modules.auth.models import User, UserRole
from app.modules.campaigns import service as campaigns
from app.modules.donations import signing
from app.modules.donations.models import (
    CallbackOutcome,
    Donation,
    DonationStatus,
    PaymentCallback,
)
from app.modules.donations.schemas import (
    AdminDonationOut,
    CallbackIn,
    CallbackResult,
    DonationCreate,
    DonationOut,
    DonorOut,
    MyDonationOut,
)

logger = logging.getLogger(__name__)

ENTITY = "donation"
ANONYMOUS = "Ẩn danh"
NOT_FOUND = "Không tìm thấy giao dịch"


def payment_url(d: Donation) -> str | None:
    return f"/api/v1/sandbox/pay/{d.payment_ref}" if d.status == DonationStatus.PENDING else None


def to_out(d: Donation) -> DonationOut:
    return DonationOut.model_validate(d).model_copy(update={"payment_url": payment_url(d)})


# --- Tạo giao dịch --------------------------------------------------------------


def _find_by_key(db: Session, donor_id: int, key: str) -> Donation | None:
    return db.scalar(
        select(Donation).where(Donation.donor_id == donor_id, Donation.idempotency_key == key)
    )


def _same_request(d: Donation, data: DonationCreate) -> Donation:
    if (d.campaign_id, d.amount) != (data.campaign_id, data.amount):
        raise ConflictError(
            "idempotency_key đã dùng cho một yêu cầu khác",
            code="idempotency_key_reused",
            details={"donation_id": d.id},
        )
    return d


def create_donation(
    db: Session, donor: User, data: DonationCreate, ip: str | None
) -> tuple[Donation, bool]:
    """Trả (giao dịch, created). Cùng key → giao dịch cũ, created=False (BR-D02, UC06-E2)."""
    existing = _find_by_key(db, donor.id, data.idempotency_key)
    if existing:
        return _same_request(existing, data), False

    campaigns.get_campaign_for_donation(db, data.campaign_id)  # 404 / 409 (UC06-E6)

    d = Donation(
        **data.model_dump(),
        donor_id=donor.id,
        status=DonationStatus.PENDING,
        payment_ref=secrets.token_urlsafe(24),
    )
    db.add(d)
    try:
        db.flush()
    except IntegrityError:
        # Hai request cùng key đến cùng lúc: request kia đã tạo trước
        db.rollback()
        existing = _find_by_key(db, donor.id, data.idempotency_key)
        if existing is None:
            raise
        return _same_request(existing, data), False

    record_audit(
        db, actor_id=donor.id, action="donation.create", entity_type=ENTITY, entity_id=d.id,
        after={"status": "pending", "campaign_id": d.campaign_id, "amount": d.amount},
        ip_address=ip,
    )
    db.commit()
    return d, True


# --- Callback -------------------------------------------------------------------


def _log_callback(db, *, valid, outcome, reason=None, payload=None, donation=None, ref=None):
    db.add(
        PaymentCallback(
            donation_id=donation.id if donation else None,
            payment_ref=ref,
            payload=payload,
            signature_valid=valid,
            outcome=outcome,
            reason=reason,
        )
    )


def _reject(db, error: AppError, **log) -> AppError:
    """Ghi nhật ký callback bị từ chối (commit riêng) rồi trả lỗi để router ném ra."""
    logger.warning("Callback thanh toán bị từ chối: %s %s", error.code, log.get("ref"))
    db.rollback()
    _log_callback(db, outcome=CallbackOutcome.REJECTED, reason=error.code, **log)
    db.commit()
    return error


def handle_callback(db: Session, body: bytes, signature: str | None) -> tuple[Donation, str]:
    """Xử lý callback từ cổng thanh toán. Trả (giao dịch, outcome)."""
    try:
        payload = json.loads(body)
    except ValueError:
        payload = None

    if not signing.verify(body, signature):  # UC06-E4
        raise _reject(
            db, UnauthorizedError("Chữ ký callback không hợp lệ", code="invalid_signature"),
            valid=False, payload=payload if isinstance(payload, dict) else None,
        )

    try:
        data = CallbackIn.model_validate(payload)
    except ValidationError:
        raise _reject(db, BadRequestError("Callback sai định dạng", code="invalid_callback"),
                      valid=True, payload=payload if isinstance(payload, dict) else None)

    d = db.scalars(
        select(Donation).where(Donation.payment_ref == data.payment_ref).with_for_update()
    ).one_or_none()
    log = {"valid": True, "payload": payload, "ref": data.payment_ref, "donation": d}
    if d is None:
        raise _reject(db, NotFoundError(NOT_FOUND, code="payment_not_found"), **log)
    if data.amount != d.amount:  # UC06-E4: sai số tiền → giữ pending
        raise _reject(
            db,
            BadRequestError("Số tiền callback không khớp giao dịch", code="amount_mismatch",
                            details={"expected": d.amount, "received": data.amount}),
            **log,
        )

    if d.status != DonationStatus.PENDING:  # UC06-E3: callback trùng
        _log_callback(db, outcome=CallbackOutcome.DUPLICATE, **{k: v for k, v in log.items()})
        db.commit()
        return d, CallbackOutcome.DUPLICATE.value

    now = datetime.now(timezone.utc)
    if data.result == CallbackResult.SUCCESS:
        d.status, d.confirmed_at = DonationStatus.CONFIRMED, now
        campaigns.add_raised_amount(db, d.campaign_id, d.amount)  # cùng transaction
        action = "donation.confirm"
    else:
        d.status, d.failed_at = DonationStatus.FAILED, now
        action = "donation.fail"

    record_audit(
        db, actor_id=None, action=action, entity_type=ENTITY, entity_id=d.id,
        before={"status": "pending"}, after={"status": d.status.value, "amount": d.amount},
    )
    _log_callback(db, outcome=CallbackOutcome.APPLIED, **log)
    db.commit()
    return d, CallbackOutcome.APPLIED.value


def build_callback(d: Donation, result: CallbackResult) -> tuple[bytes, str]:
    """Body + chữ ký mà cổng thanh toán (sandbox) gửi về."""
    body = signing.encode_payload(
        {"payment_ref": d.payment_ref, "result": result.value, "amount": d.amount}
    )
    return body, signing.sign(body)


# --- Đọc ------------------------------------------------------------------------


def get_by_ref(db: Session, payment_ref: str) -> Donation:
    d = db.scalar(select(Donation).where(Donation.payment_ref == payment_ref))
    if d is None:
        raise NotFoundError(NOT_FOUND)
    return d


def get_for_view(db: Session, donation_id: int, user: User) -> Donation:
    """Người quyên góp hoặc Admin; người khác → 404."""
    d = db.get(Donation, donation_id)
    if d is None or (d.donor_id != user.id and user.role != UserRole.ADMIN):
        raise NotFoundError(NOT_FOUND)
    return d


def list_mine(db: Session, user: User, params: PageParams) -> Page[MyDonationOut]:
    stmt = select(Donation).where(Donation.donor_id == user.id).order_by(Donation.id.desc())
    page = paginate(db, stmt, params)
    titles = campaigns.get_titles(db, {d.campaign_id for d in page.items})
    return Page[MyDonationOut](
        **page.model_dump(exclude={"items"}),
        items=[
            MyDonationOut(**to_out(d).model_dump(), campaign_title=titles.get(d.campaign_id))
            for d in page.items
        ],
    )


def list_all(
    db: Session,
    params: PageParams,
    campaign_id: int | None,
    status: DonationStatus | None,
) -> Page[AdminDonationOut]:
    stmt = select(Donation)
    if campaign_id:
        stmt = stmt.where(Donation.campaign_id == campaign_id)
    if status:
        stmt = stmt.where(Donation.status == status)
    page = paginate(db, stmt.order_by(Donation.id.desc()), params)
    names = auth_service.get_full_names(db, {d.donor_id for d in page.items})
    return Page[AdminDonationOut](
        **page.model_dump(exclude={"items"}),
        items=[
            AdminDonationOut(
                **to_out(d).model_dump(),
                donor_id=d.donor_id,
                donor_name=names.get(d.donor_id),
                payment_ref=d.payment_ref,
                updated_at=d.updated_at,
            )
            for d in page.items
        ],
    )


def list_donors(
    db: Session, campaign_id: int, user: User | None, params: PageParams
) -> Page[DonorOut]:
    """S-D04: chỉ giao dịch confirmed; ẩn danh hiện "Ẩn danh" (BR-D06)."""
    campaigns.get_visible(db, campaign_id, user)  # chiến dịch nháp → 404 với khách
    stmt = (
        select(Donation)
        .where(Donation.campaign_id == campaign_id, Donation.status == DonationStatus.CONFIRMED)
        .order_by(Donation.confirmed_at.desc(), Donation.id.desc())
    )
    page = paginate(db, stmt, params)
    names = auth_service.get_full_names(
        db, {d.donor_id for d in page.items if not d.is_anonymous}
    )
    return Page[DonorOut](
        **page.model_dump(exclude={"items"}),
        items=[
            DonorOut(
                name=ANONYMOUS if d.is_anonymous else names.get(d.donor_id, ANONYMOUS),
                amount=d.amount,
                confirmed_at=d.confirmed_at,
            )
            for d in page.items
        ],
    )


# --- Cho module finance (D04): khoản thu = giao dịch đã xác nhận ---------------------


@dataclass(frozen=True)
class IncomeEntry:
    id: int
    campaign_id: int
    amount: int
    confirmed_at: datetime
    donor_name: str  # "Ẩn danh" nếu người quyên góp chọn ẩn danh (BR-D06)


def _confirmed_filter(campaign_ids: list[int], since: datetime | None, until: datetime | None):
    cond = [Donation.status == DonationStatus.CONFIRMED, Donation.campaign_id.in_(campaign_ids)]
    if since is not None:
        cond.append(Donation.confirmed_at >= since)
    if until is not None:
        cond.append(Donation.confirmed_at < until)
    return cond


def confirmed_totals(
    db: Session, campaign_ids: list[int], since: datetime | None = None, until: datetime | None = None
) -> dict[int, tuple[int, int]]:
    """{campaign_id: (tổng tiền, số giao dịch)} – CHỈ giao dịch confirmed (BR-C06)."""
    if not campaign_ids:
        return {}
    rows = db.execute(
        select(Donation.campaign_id, func.coalesce(func.sum(Donation.amount), 0), func.count())
        .where(*_confirmed_filter(campaign_ids, since, until))
        .group_by(Donation.campaign_id)
    )
    return {cid: (int(total), n) for cid, total, n in rows}


def confirmed_entries(
    db: Session, campaign_ids: list[int], limit: int,
    since: datetime | None = None, until: datetime | None = None,
) -> list[IncomeEntry]:
    """`limit` giao dịch confirmed mới nhất (theo thời điểm xác nhận)."""
    if not campaign_ids or limit <= 0:
        return []
    rows = list(db.scalars(
        select(Donation)
        .where(*_confirmed_filter(campaign_ids, since, until))
        .order_by(Donation.confirmed_at.desc(), Donation.id.desc())
        .limit(limit)
    ))
    names = auth_service.get_full_names(db, {d.donor_id for d in rows if not d.is_anonymous})
    return [
        IncomeEntry(d.id, d.campaign_id, d.amount, d.confirmed_at,
                    ANONYMOUS if d.is_anonymous else names.get(d.donor_id, ANONYMOUS))
        for d in rows
    ]
