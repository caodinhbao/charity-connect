"""Thu chi công khai + quản lý khoản chi (UC04, D04).

- Khoản thu = giao dịch quyên góp **đã xác nhận** (lấy qua `donations.service`, BR-C06).
  Không có bảng thu riêng → báo cáo luôn khớp số "đã nhận" của chiến dịch.
- Khoản chi do Admin ghi nhận, bắt buộc chứng từ; không sửa/xoá, chỉ huỷ kèm lý do.
- Tổng chi của chiến dịch không vượt tổng thu đã xác nhận (khoá dòng chiến dịch khi ghi chi).
- Chỉ chiến dịch đã công khai (published/closed) xuất hiện trong báo cáo; không có dữ liệu riêng
  tư (người quyên góp ẩn danh hiện "Ẩn danh", chứng từ chỉ trả khi được đánh dấu công khai).
"""

from datetime import date, datetime, time, timedelta, timezone

from fastapi import UploadFile
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.clock import VN_TZ, today_vn
from app.core.errors import BadRequestError, ConflictError, NotFoundError
from app.core.pagination import Page, PageParams, paginate
from app.core.uploads import delete_file, media_type, read_file, read_upload, save_file
from app.modules.audit.service import record_audit
from app.modules.auth import service as auth_service
from app.modules.auth.models import User, UserRole
from app.modules.campaigns import service as campaigns
from app.modules.campaigns.schemas import CampaignOut
from app.modules.donations import service as donations
from app.modules.finance.models import Expense, ExpenseStatus
from app.modules.finance.schemas import (
    CampaignBrief,
    CampaignFinance,
    EntryType,
    ExpenseOut,
    FinanceSummary,
    LedgerEntry,
)

ENTITY = "expense"
UPLOAD_SUBDIR = "expenses"
NOT_FOUND = "Không tìm thấy khoản chi"


# --- Bộ lọc --------------------------------------------------------------------------------


def _range(date_from: date | None, date_to: date | None) -> tuple[datetime | None, datetime | None]:
    """Khoảng ngày (giờ Việt Nam, gồm cả 2 đầu) → [since, until) để lọc thời điểm xác nhận."""
    if date_from and date_to and date_from > date_to:
        raise BadRequestError("Ngày bắt đầu phải trước hoặc bằng ngày kết thúc", code="invalid_date_range")
    since = datetime.combine(date_from, time.min, VN_TZ) if date_from else None
    until = datetime.combine(date_to + timedelta(days=1), time.min, VN_TZ) if date_to else None
    return since, until


def _scope(db: Session, campaign_id: int | None) -> list[int]:
    """Chiến dịch trong báo cáo: một chiến dịch (phải đã công khai, nháp → 404) hoặc tất cả."""
    if campaign_id is None:
        return campaigns.public_ids(db)
    ids = campaigns.public_ids(db, {campaign_id})
    if not ids:
        raise NotFoundError("Không tìm thấy chiến dịch")
    return ids


def _recorded(campaign_ids: list[int], date_from: date | None, date_to: date | None):
    cond = [Expense.status == ExpenseStatus.RECORDED, Expense.campaign_id.in_(campaign_ids)]
    if date_from:
        cond.append(Expense.spent_on >= date_from)
    if date_to:
        cond.append(Expense.spent_on <= date_to)
    return cond


def _expense_totals(db: Session, campaign_ids: list[int], date_from=None, date_to=None
                    ) -> dict[int, tuple[int, int]]:
    if not campaign_ids:
        return {}
    rows = db.execute(
        select(Expense.campaign_id, func.coalesce(func.sum(Expense.amount), 0), func.count())
        .where(*_recorded(campaign_ids, date_from, date_to))
        .group_by(Expense.campaign_id)
    )
    return {cid: (int(total), n) for cid, total, n in rows}


def _brief(c: CampaignOut) -> CampaignBrief:
    return CampaignBrief(id=c.id, title=c.title, status=c.status, goal_amount=c.goal_amount,
                         raised_amount=c.raised_amount, progress_percent=c.progress_percent)


def _totals(income: tuple[int, int], expense: tuple[int, int]) -> dict:
    return {
        "total_income": income[0], "income_count": income[1],
        "total_expense": expense[0], "expense_count": expense[1],
        "balance": income[0] - expense[0],
    }


def _sum(values) -> tuple[int, int]:
    total = count = 0
    for t, n in values:
        total, count = total + t, count + n
    return total, count


# --- Báo cáo công khai -----------------------------------------------------------------------


def summary(db: Session, campaign_id: int | None = None,
            date_from: date | None = None, date_to: date | None = None) -> FinanceSummary:
    """Tổng thu đã xác nhận, tổng chi đã ghi nhận, số dư (WF06)."""
    since, until = _range(date_from, date_to)
    ids = _scope(db, campaign_id)
    income = _sum(donations.confirmed_totals(db, ids, since, until).values())
    expense = _sum(_expense_totals(db, ids, date_from, date_to).values())
    brief = _brief(campaigns.public_outs(db, ids)[campaign_id]) if campaign_id else None
    return FinanceSummary(**_totals(income, expense), campaign=brief,
                          date_from=date_from, date_to=date_to)


def campaign_finances(db: Session, params: PageParams) -> Page[CampaignFinance]:
    """Thu – chi – số dư từng chiến dịch đã công khai, mới nhất trước."""
    all_ids = campaigns.public_ids(db)
    ids = all_ids[params.offset: params.offset + params.limit]
    outs = campaigns.public_outs(db, ids)
    income = donations.confirmed_totals(db, ids)
    expense = _expense_totals(db, ids)
    items = [
        CampaignFinance(campaign=_brief(outs[i]),
                        **_totals(income.get(i, (0, 0)), expense.get(i, (0, 0))))
        for i in ids
    ]
    total = len(all_ids)
    return Page[CampaignFinance](items=items, total=total, page=params.page,
                                 page_size=params.page_size,
                                 total_pages=-(-total // params.page_size) if total else 0)


def _end_of_day(d: date) -> datetime:
    return datetime.combine(d, time.max, VN_TZ)


def ledger(db: Session, params: PageParams, campaign_id: int | None = None,
           date_from: date | None = None, date_to: date | None = None,
           entry_type: EntryType | None = None) -> Page[LedgerEntry]:
    """Danh sách thu + chi trộn theo ngày, mới nhất trước, có phân trang.

    Mỗi nguồn lấy tối đa `offset + page_size` dòng mới nhất rồi trộn – đủ để cắt đúng trang
    mà không phải tải toàn bộ lịch sử.
    """
    since, until = _range(date_from, date_to)
    ids = _scope(db, campaign_id)
    need = params.offset + params.limit
    rows: list[tuple[datetime, int, LedgerEntry]] = []
    total = 0

    if entry_type in (None, EntryType.INCOME):
        total += _sum(donations.confirmed_totals(db, ids, since, until).values())[1]
        for e in donations.confirmed_entries(db, ids, need, since, until):
            at = e.confirmed_at.astimezone(VN_TZ)
            desc = "Quyên góp ẩn danh" if e.donor_name == donations.ANONYMOUS else f"Quyên góp từ {e.donor_name}"
            rows.append((at, e.id, LedgerEntry(
                type=EntryType.INCOME, ref=f"GD-{e.id}", date=at.date(), campaign_id=e.campaign_id,
                campaign_title="", description=desc, amount=e.amount,
            )))

    if entry_type in (None, EntryType.EXPENSE):
        total += _sum(_expense_totals(db, ids, date_from, date_to).values())[1]
        for x in db.scalars(
            select(Expense).where(*_recorded(ids, date_from, date_to))
            .order_by(Expense.spent_on.desc(), Expense.id.desc()).limit(need)
        ):
            rows.append((_end_of_day(x.spent_on), x.id, LedgerEntry(
                type=EntryType.EXPENSE, ref=f"CHI-{x.id}", date=x.spent_on, campaign_id=x.campaign_id,
                campaign_title="", description=x.description, amount=x.amount, category=x.category,
                payee=x.payee, receipt_url=_public_receipt_url(x),
            )))

    rows.sort(key=lambda r: (r[0], r[1]), reverse=True)
    page_rows = [r[2] for r in rows[params.offset: need]]
    titles = campaigns.get_titles(db, {r.campaign_id for r in page_rows})
    for r in page_rows:
        r.campaign_title = titles.get(r.campaign_id, "")
    return Page[LedgerEntry](items=page_rows, total=total, page=params.page,
                             page_size=params.page_size,
                             total_pages=-(-total // params.page_size) if total else 0)


def _public_receipt_url(x: Expense) -> str | None:
    return f"/api/v1/finance/expenses/{x.id}/receipt" if x.receipt_public else None


# --- Admin: khoản chi ------------------------------------------------------------------------


def _audit(db, admin: User, x: Expense, action: str, ip, before: dict | None, after: dict) -> None:
    record_audit(db, actor_id=admin.id, action=action, entity_type=ENTITY, entity_id=x.id,
                 before=before, after=after, ip_address=ip)


def _clean(text: str | None, field: str, required: bool = False) -> str | None:
    value = (text or "").strip() or None
    if required and value is None:
        raise BadRequestError(f"Thiếu {field}", code="validation_error", details={"field": field})
    return value


def create_expense(
    db: Session, admin: User, *, campaign_id: int, amount: int, spent_on: date, description: str,
    category: str | None, payee: str | None, receipt_public: bool, file: UploadFile | None,
    ip: str | None,
) -> Expense:
    """Ghi nhận khoản chi kèm chứng từ (bắt buộc). Tổng chi không vượt tổng thu đã xác nhận."""
    description = _clean(description, "description", required=True)
    if file is None:
        raise BadRequestError("Cần tải lên chứng từ (hoá đơn, biên nhận…)", code="receipt_required")

    admin_id = admin.id
    c = campaigns.lock_public(db, campaign_id)  # khoá: 2 khoản chi đồng thời không cùng vượt số dư
    if spent_on > today_vn():
        raise BadRequestError("Ngày chi không được ở tương lai", code="invalid_spent_on")
    if spent_on < c.start_date:
        raise BadRequestError("Ngày chi phải từ ngày bắt đầu chiến dịch", code="invalid_spent_on",
                              details={"start_date": c.start_date.isoformat()})

    income = donations.confirmed_totals(db, [c.id]).get(c.id, (0, 0))[0]
    spent = _expense_totals(db, [c.id]).get(c.id, (0, 0))[0]
    if spent + amount > income:
        raise ConflictError(
            "Khoản chi vượt số dư của chiến dịch (tổng thu đã xác nhận − tổng chi)",
            code="insufficient_balance",
            details={"balance": income - spent, "amount": amount},
        )

    upload = read_upload(file)  # JPG/PNG/PDF, giới hạn dung lượng
    stored = save_file(UPLOAD_SUBDIR, upload)
    try:
        x = Expense(
            campaign_id=c.id, amount=amount, spent_on=spent_on, description=description,
            category=_clean(category, "category"), payee=_clean(payee, "payee"),
            receipt=stored, receipt_name=upload.original_name, receipt_public=receipt_public,
            created_by=admin_id,
        )
        db.add(x)
        db.flush()
        _audit(db, admin, x, "expense.create", ip, None, {
            "campaign_id": c.id, "amount": amount, "spent_on": spent_on,
            "receipt_public": receipt_public, "receipt_size_bytes": upload.size,
        })
        db.commit()
    except Exception:
        db.rollback()
        delete_file(stored)
        raise
    db.refresh(x)
    return x


def _lock(db: Session, expense_id: int) -> Expense:
    x = db.scalars(select(Expense).where(Expense.id == expense_id).with_for_update()).one_or_none()
    if x is None:
        raise NotFoundError(NOT_FOUND)
    return x


def void_expense(db: Session, admin: User, expense_id: int, reason: str, ip: str | None) -> Expense:
    """Huỷ khoản chi ghi sai – giữ bản ghi + lý do để đối soát, không tính vào tổng chi."""
    x = _lock(db, expense_id)
    if x.status == ExpenseStatus.VOIDED:
        raise ConflictError("Khoản chi đã bị huỷ trước đó", code="expense_already_voided")
    admin_id = admin.id
    x.voided_at, x.voided_by, x.void_reason = datetime.now(timezone.utc), admin_id, reason
    x.status = ExpenseStatus.VOIDED
    _audit(db, admin, x, "expense.void", ip, {"status": "recorded"},
           {"status": "voided", "reason": reason, "amount": x.amount})
    db.commit()
    db.refresh(x)
    return x


def set_receipt_visibility(db: Session, admin: User, expense_id: int, public: bool,
                           ip: str | None) -> Expense:
    """Bật/tắt công khai chứng từ (vd. phát hiện chứng từ có thông tin cá nhân → tắt ngay)."""
    x = _lock(db, expense_id)
    if x.receipt_public != public:
        before = x.receipt_public
        x.receipt_public = public
        _audit(db, admin, x, "expense.receipt_visibility", ip,
               {"receipt_public": before}, {"receipt_public": public})
        db.commit()
        db.refresh(x)
    return x


def get_receipt(db: Session, expense_id: int, user: User | None) -> tuple[bytes, str, str]:
    """Admin: mọi chứng từ. Người khác: chỉ chứng từ công khai của khoản chi còn hiệu lực
    thuộc chiến dịch đã công khai; còn lại → 404 (không lộ là có tồn tại)."""
    x = db.get(Expense, expense_id)
    is_admin = user is not None and user.role == UserRole.ADMIN
    visible = x is not None and (is_admin or (
        x.receipt_public and x.status == ExpenseStatus.RECORDED
        and bool(campaigns.public_ids(db, {x.campaign_id}))
    ))
    if not visible:
        raise NotFoundError("Không tìm thấy chứng từ")
    data = read_file(x.receipt)
    if data is None:
        raise NotFoundError("File chứng từ không còn", code="file_missing")
    return data, x.receipt_name, media_type(x.receipt)


def to_admin_out(db: Session, x: Expense, titles=None, names=None) -> ExpenseOut:
    titles = titles if titles is not None else campaigns.get_titles(db, {x.campaign_id})
    names = names if names is not None else auth_service.get_full_names(db, {x.created_by})
    return ExpenseOut(
        id=x.id, ref=f"CHI-{x.id}", campaign_id=x.campaign_id, campaign_title=titles.get(x.campaign_id),
        amount=x.amount, spent_on=x.spent_on, description=x.description, category=x.category,
        payee=x.payee, receipt_name=x.receipt_name, receipt_public=x.receipt_public,
        receipt_url=f"/api/v1/finance/expenses/{x.id}/receipt", status=x.status,
        created_by=x.created_by, created_by_name=names.get(x.created_by), created_at=x.created_at,
        voided_at=x.voided_at, voided_by=x.voided_by, void_reason=x.void_reason,
    )


def list_expenses(db: Session, params: PageParams, campaign_id: int | None = None,
                  status: ExpenseStatus | None = None) -> Page[ExpenseOut]:
    """[Admin] Mọi khoản chi (kể cả đã huỷ), mới ghi trước."""
    stmt = select(Expense).order_by(Expense.id.desc())
    if campaign_id is not None:
        stmt = stmt.where(Expense.campaign_id == campaign_id)
    if status is not None:
        stmt = stmt.where(Expense.status == status)
    page = paginate(db, stmt, params)
    titles = campaigns.get_titles(db, {x.campaign_id for x in page.items})
    names = auth_service.get_full_names(db, {x.created_by for x in page.items})
    return Page[ExpenseOut](
        **page.model_dump(exclude={"items"}),
        items=[to_admin_out(db, x, titles, names) for x in page.items],
    )


# --- Cho chatbot (BR-R01: báo cáo thu chi là dữ liệu công khai) ------------------------------


def _vnd(n: int) -> str:
    # Cùng cách viết với số liệu chiến dịch (campaigns.live_facts) trong ngữ cảnh chatbot
    return f"{n:,}".replace(",", ".") + " đồng"


def public_facts(db: Session, campaign_ids: set[int], recent: int = 3) -> dict[int, str]:
    """{campaign_id: tóm tắt thu chi công khai} cho các chiến dịch đã công khai trong danh sách.

    Chỉ dùng dữ liệu đã công khai trên trang /finance: tổng thu đã xác nhận, tổng chi (không tính
    khoản đã huỷ), số dư và vài khoản chi gần nhất (nội dung, đơn vị nhận, số tiền, ngày).
    """
    ids = campaigns.public_ids(db, campaign_ids) if campaign_ids else []
    if not ids:
        return {}
    income = donations.confirmed_totals(db, ids)
    expense = _expense_totals(db, ids)
    out: dict[int, str] = {}
    for cid in ids:
        got, spent = income.get(cid, (0, 0))[0], expense.get(cid, (0, 0))
        text = (f"Thu chi công khai: tổng thu đã xác nhận {_vnd(got)}, tổng chi {_vnd(spent[0])}"
                f" ({spent[1]} khoản chi), số dư {_vnd(got - spent[0])}")
        if spent[1]:
            rows = db.scalars(
                select(Expense).where(*_recorded([cid], None, None))
                .order_by(Expense.spent_on.desc(), Expense.id.desc()).limit(recent)
            )
            items = [
                f"{x.spent_on:%d/%m/%Y} {x.description}{f' ({x.payee})' if x.payee else ''}: {_vnd(x.amount)}"
                for x in rows
            ]
            text += "; khoản chi gần nhất: " + "; ".join(items)
        out[cid] = text + f"; chi tiết và chứng từ tại /finance?campaign={cid}"
    return out
