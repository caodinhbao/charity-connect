from fastapi import APIRouter, Depends, Header, Query, Request, Response, status
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.pagination import Page, PageParams
from app.modules.audit.service import client_ip
from app.modules.auth.dependencies import get_current_user, get_optional_user, require_admin
from app.modules.auth.models import User
from app.modules.donations import service
from app.modules.donations.models import DonationStatus
from app.modules.donations.schemas import (
    AdminDonationOut,
    CallbackOut,
    DonationCreate,
    DonationOut,
    DonorOut,
    MyDonationOut,
)
from app.modules.donations.signing import SIGNATURE_HEADER

router = APIRouter()


@router.post(
    "",
    response_model=DonationOut,
    status_code=status.HTTP_201_CREATED,
    summary="Tạo giao dịch quyên góp (pending) → chuyển người dùng tới `payment_url`",
    responses={
        200: {"description": "Cùng `idempotency_key` → trả giao dịch đã có, không tạo mới"},
        409: {"description": "`campaign_not_accepting`, `idempotency_key_reused`"},
        422: {"description": "Số tiền < 10.000 hoặc không phải số nguyên"},
    },
)
def create_donation(
    data: DonationCreate,
    request: Request,
    response: Response,
    user: User = Depends(get_current_user),  # QĐ1: bắt buộc đăng nhập
    db: Session = Depends(get_db),
):
    donation, created = service.create_donation(db, user, data, client_ip(request))
    if not created:
        response.status_code = status.HTTP_200_OK
    return service.to_out(donation)


@router.post(
    "/callback",
    response_model=CallbackOut,
    summary="Callback từ cổng thanh toán (ký HMAC-SHA256 trên body, header X-Signature)",
    responses={
        401: {"description": "`invalid_signature`"},
        400: {"description": "`amount_mismatch`, `invalid_callback`"},
        404: {"description": "`payment_not_found`"},
    },
)
async def payment_callback(
    request: Request,
    x_signature: str | None = Header(None, alias=SIGNATURE_HEADER),
    db: Session = Depends(get_db),
):
    body = await request.body()  # chữ ký tính trên đúng byte gốc
    donation, outcome = service.handle_callback(db, body, x_signature)
    return CallbackOut(donation_id=donation.id, status=donation.status, outcome=outcome)


@router.get("/me", response_model=Page[MyDonationOut], summary="Lịch sử quyên góp của tôi")
def my_donations(
    params: PageParams = Depends(),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return service.list_mine(db, user, params)


@router.get(
    "/campaigns/{campaign_id}/donors",
    response_model=Page[DonorOut],
    summary="Danh sách người ủng hộ công khai (chỉ giao dịch đã xác nhận)",
)
def campaign_donors(
    campaign_id: int,
    params: PageParams = Depends(),
    user: User | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    return service.list_donors(db, campaign_id, user, params)


@router.get(
    "",
    response_model=Page[AdminDonationOut],
    summary="[Admin] Danh sách giao dịch, lọc theo chiến dịch / trạng thái",
)
def list_donations(
    campaign_id: int | None = Query(None),
    status: DonationStatus | None = Query(None),
    params: PageParams = Depends(),
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return service.list_all(db, params, campaign_id, status)


@router.get(
    "/{donation_id}",
    response_model=DonationOut,
    summary="Trạng thái giao dịch (trang kết quả thanh toán hỏi lại định kỳ)",
)
def get_donation(
    donation_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return service.to_out(service.get_for_view(db, donation_id, user))
