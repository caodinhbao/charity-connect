"""Schema quyên góp hiện vật (UC07, FR-INK)."""

from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, Field

from app.modules.campaigns.schemas import OptText, Text
from app.modules.donations.models import DeliveryMethod, InKindStatus

MAX_QUANTITY = 1_000_000


class PledgeCreate(BaseModel):
    """S-D06 – Form cam kết hiện vật."""

    campaign_id: int = Field(gt=0)
    item_id: int = Field(gt=0, description="Món trong `needed_items` của chiến dịch")
    # strict: "5" hay 2.5 → 422 (UC07-E1)
    quantity: int = Field(gt=0, le=MAX_QUANTITY, strict=True)
    delivery_method: DeliveryMethod
    expected_date: date = Field(description="Ngày dự kiến gửi/mang tới (từ hôm nay tới hết chiến dịch)")
    note: OptText(500) = None


class ReceiveIn(BaseModel):
    """Admin xác nhận đã tiếp nhận – số thực nhận có thể khác số cam kết (BR-D09)."""

    received_quantity: int = Field(gt=0, le=MAX_QUANTITY, strict=True)
    note: OptText(500) = None


class CancelIn(BaseModel):
    """Nhà hảo tâm huỷ: lý do tuỳ chọn. Admin huỷ cam kết quá hạn: bắt buộc lý do."""

    reason: OptText(500) = None


class AdminCancelIn(BaseModel):
    reason: Text(500)


class PledgeOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    campaign_id: int
    item_id: int
    item_name: str | None = None
    item_unit: str | None = None
    campaign_title: str | None = None
    quantity: int = Field(description="Số cam kết")
    received_quantity: int | None = Field(description="Số thực nhận (sau khi tiếp nhận)")
    delivery_method: DeliveryMethod
    expected_date: date
    note: str | None
    status: InKindStatus
    received_at: datetime | None
    received_note: str | None
    delivered_at: datetime | None
    delivery_note: str | None
    has_delivery_proof: bool = False
    cancelled_at: datetime | None
    cancel_reason: str | None
    created_at: datetime
    instructions: str | None = Field(
        None, description="Hướng dẫn gửi hàng (khi còn `pledged`)"
    )


class AdminPledgeOut(PledgeOut):
    donor_id: int
    donor_name: str | None
    is_overdue: bool = Field(description="Còn `pledged` mà đã quá ngày dự kiến (Admin được huỷ)")
    updated_at: datetime
