from datetime import datetime
from enum import Enum
from typing import Annotated

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field, StrictInt, StringConstraints

from app.modules.donations.models import MIN_AMOUNT, DonationStatus

MAX_AMOUNT = 1_000_000_000  # 1 tỷ VND / lần – chặn nhập nhầm


def _blank_to_none(v):
    if isinstance(v, str):
        v = v.strip()
        return v or None
    return v


class DonationCreate(BaseModel):
    campaign_id: int
    # StrictInt: 50000.5 hay "50000" đều bị từ chối (E5: phải là số nguyên)
    amount: StrictInt = Field(ge=MIN_AMOUNT, le=MAX_AMOUNT, description="VND, ≥ 10.000")
    message: Annotated[
        Annotated[str, StringConstraints(max_length=200)] | None, BeforeValidator(_blank_to_none)
    ] = None
    is_anonymous: bool = False
    idempotency_key: Annotated[
        str, StringConstraints(pattern=r"^[A-Za-z0-9_-]{8,64}$")
    ] = Field(description="Client sinh (vd. UUID) cho mỗi lần bấm Thanh toán; thử lại dùng key mới")


class DonationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    campaign_id: int
    amount: int
    message: str | None
    is_anonymous: bool
    status: DonationStatus
    payment_url: str | None = Field(None, description="Chỉ có khi còn pending")
    created_at: datetime
    confirmed_at: datetime | None
    failed_at: datetime | None


class MyDonationOut(DonationOut):
    campaign_title: str | None


class AdminDonationOut(DonationOut):
    donor_id: int
    donor_name: str | None
    payment_ref: str
    updated_at: datetime


class DonorOut(BaseModel):
    """Dòng công khai trong danh sách người ủng hộ (S-D04) – chỉ giao dịch confirmed."""

    name: str = Field(description='Họ tên hoặc "Ẩn danh"')
    amount: int
    confirmed_at: datetime


class CallbackResult(str, Enum):
    SUCCESS = "success"
    FAILED = "failed"


class CallbackIn(BaseModel):
    payment_ref: Annotated[str, StringConstraints(max_length=64)]
    result: CallbackResult
    amount: StrictInt


class CallbackOut(BaseModel):
    donation_id: int
    status: DonationStatus
    outcome: str
