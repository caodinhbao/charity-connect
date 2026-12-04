"""API thu chi – prefix `/api/v1/finance` (UC04, D04).

Công khai (khách xem được): tổng hợp, thu chi theo chiến dịch, danh sách thu chi, chứng từ công khai.
Admin: ghi nhận / huỷ khoản chi, bật tắt công khai chứng từ, danh sách đầy đủ.
"""

from datetime import date

from fastapi import APIRouter, Depends, File, Form, Query, Request, UploadFile, status
from fastapi.responses import Response
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.pagination import Page, PageParams
from app.core.uploads import file_response
from app.modules.audit.service import client_ip
from app.modules.auth.dependencies import get_optional_user, require_admin
from app.modules.auth.models import User
from app.modules.finance import service
from app.modules.finance.models import ExpenseStatus
from app.modules.finance.schemas import (
    MAX_EXPENSE,
    CampaignFinance,
    EntryType,
    ExpenseOut,
    FinanceSummary,
    LedgerEntry,
    ReceiptVisibilityIn,
    VoidIn,
)

router = APIRouter()

_CAMPAIGN = Query(None, gt=0, description="Lọc theo chiến dịch (đã công khai; nháp → 404)")
_FROM = Query(None, alias="from", description="Từ ngày (YYYY-MM-DD, giờ Việt Nam)")
_TO = Query(None, alias="to", description="Đến ngày, gồm cả ngày này")
_RANGE = {400: {"description": "`invalid_date_range`"}, 404: {"description": "Chiến dịch không tồn tại / nháp"}}


# --- Công khai ------------------------------------------------------------------------------


@router.get("/summary", response_model=FinanceSummary, responses=_RANGE,
            summary="Tổng thu đã xác nhận, tổng chi, số dư (toàn hệ thống hoặc 1 chiến dịch)")
def get_summary(
    campaign_id: int | None = _CAMPAIGN,
    date_from: date | None = _FROM,
    date_to: date | None = _TO,
    db: Session = Depends(get_db),
):
    return service.summary(db, campaign_id, date_from, date_to)


@router.get("/campaigns", response_model=Page[CampaignFinance],
            summary="Thu – chi – số dư từng chiến dịch đã công khai")
def list_campaign_finances(params: PageParams = Depends(), db: Session = Depends(get_db)):
    return service.campaign_finances(db, params)


@router.get("/ledger", response_model=Page[LedgerEntry], responses=_RANGE,
            summary="Danh sách thu chi công khai (mới nhất trước)")
def get_ledger(
    campaign_id: int | None = _CAMPAIGN,
    date_from: date | None = _FROM,
    date_to: date | None = _TO,
    type: EntryType | None = Query(None, description="income | expense; bỏ trống = cả hai"),  # noqa: A002
    params: PageParams = Depends(),
    db: Session = Depends(get_db),
):
    return service.ledger(db, params, campaign_id, date_from, date_to, type)


@router.get("/expenses/{expense_id}/receipt", response_class=Response,
            responses={404: {"description": "Không có / chưa công khai"}},
            summary="Tải chứng từ (khách: chỉ chứng từ công khai; Admin: mọi chứng từ)")
def download_receipt(
    expense_id: int,
    user: User | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    data, name, content_type = service.get_receipt(db, expense_id, user)
    return file_response(data, content_type, name)


# --- Admin --------------------------------------------------------------------------------


@router.post(
    "/expenses",
    response_model=ExpenseOut,
    status_code=status.HTTP_201_CREATED,
    summary="[Admin] Ghi nhận khoản chi kèm chứng từ (JPG, PNG, PDF)",
    responses={
        400: {"description": "`receipt_required`, `invalid_spent_on`, `file_type_not_allowed`, `file_too_large`"},
        404: {"description": "Chiến dịch không tồn tại / còn nháp"},
        409: {"description": "`insufficient_balance` – vượt tổng thu đã xác nhận − tổng chi"},
    },
)
def create_expense(
    request: Request,
    campaign_id: int = Form(..., gt=0),
    amount: int = Form(..., gt=0, le=MAX_EXPENSE, description="VND, số nguyên"),
    spent_on: date = Form(..., description="Ngày chi (không ở tương lai)"),
    description: str = Form(..., min_length=1, max_length=500, description="Nội dung chi – công khai"),
    category: str | None = Form(None, max_length=50),
    payee: str | None = Form(None, max_length=200, description="Đơn vị nhận tiền – công khai"),
    receipt_public: bool = Form(False, description="Cho phép công khai chứng từ"),
    file: UploadFile | None = File(None, description="Chứng từ: hoá đơn, biên nhận…"),
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    x = service.create_expense(
        db, admin, campaign_id=campaign_id, amount=amount, spent_on=spent_on,
        description=description, category=category, payee=payee, receipt_public=receipt_public,
        file=file, ip=client_ip(request),
    )
    return service.to_admin_out(db, x)


@router.get("/expenses", response_model=Page[ExpenseOut],
            summary="[Admin] Mọi khoản chi, kể cả đã huỷ")
def list_expenses(
    campaign_id: int | None = Query(None, gt=0),
    status: ExpenseStatus | None = Query(None),
    params: PageParams = Depends(),
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return service.list_expenses(db, params, campaign_id, status)


@router.post("/expenses/{expense_id}/void", response_model=ExpenseOut,
             responses={409: {"description": "`expense_already_voided`"}},
             summary="[Admin] Huỷ khoản chi ghi sai (bắt buộc lý do; không xoá)")
def void_expense(
    expense_id: int,
    data: VoidIn,
    request: Request,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return service.to_admin_out(db, service.void_expense(db, admin, expense_id, data.reason, client_ip(request)))


@router.put("/expenses/{expense_id}/receipt-visibility", response_model=ExpenseOut,
            summary="[Admin] Bật/tắt công khai chứng từ")
def set_receipt_visibility(
    expense_id: int,
    data: ReceiptVisibilityIn,
    request: Request,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    x = service.set_receipt_visibility(db, admin, expense_id, data.public, client_ip(request))
    return service.to_admin_out(db, x)
