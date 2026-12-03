from datetime import date, datetime
from enum import Enum
from typing import Annotated

from pydantic import (
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    StringConstraints,
    ValidationInfo,
    computed_field,
    field_validator,
)

from app.modules.campaigns.models import CampaignStatus

MAX_GOAL = 100_000_000_000  # 100 tỷ VND – chặn số nhập nhầm
MAX_ITEMS = 50


def _strip(v):
    return v.strip() if isinstance(v, str) else v


def Text(max_length: int):  # noqa: N802 – dùng như kiểu dữ liệu
    """Chuỗi bắt buộc, tự bỏ khoảng trắng hai đầu, không được rỗng."""
    return Annotated[
        str, BeforeValidator(_strip), StringConstraints(min_length=1, max_length=max_length)
    ]


def _blank_to_none(v):
    v = _strip(v)
    return v or None


def OptText(max_length: int):  # noqa: N802
    """Chuỗi tuỳ chọn; chuỗi trắng → None."""
    return Annotated[
        Annotated[str, StringConstraints(max_length=max_length)] | None,
        BeforeValidator(_blank_to_none),
    ]


class NeededItemIn(BaseModel):
    name: Text(150)
    unit: Text(30)
    quantity: int = Field(gt=0, le=1_000_000)


def _check_items(items: list[NeededItemIn] | None) -> list[NeededItemIn] | None:
    if items:
        names = [i.name.casefold() for i in items]
        if len(names) != len(set(names)):
            raise ValueError("Tên hiện vật bị trùng")
    return items


class CampaignCreate(BaseModel):
    profile_id: int
    title: Text(200)
    description: Text(10_000)
    goal_amount: int = Field(gt=0, le=MAX_GOAL, description="VND, số nguyên")
    category: OptText(50) = None
    region: OptText(100) = None
    start_date: date
    end_date: date
    needed_items: list[NeededItemIn] = Field(default_factory=list, max_length=MAX_ITEMS)

    @field_validator("needed_items")
    @classmethod
    def _unique_items(cls, v):
        return _check_items(v)

    @field_validator("end_date")
    @classmethod
    def _end_after_start(cls, v: date, info: ValidationInfo) -> date:
        # Lỗi gắn vào trường end_date để FE hiện đúng ô
        start = info.data.get("start_date")
        if start and v <= start:
            raise ValueError("Ngày kết thúc phải sau ngày bắt đầu")
        return v


class CampaignUpdate(BaseModel):
    """Chỉ gửi trường cần đổi. `published`: chỉ được đổi description, is_featured (FR-CAM-04)."""

    title: Text(200) | None = None
    description: Text(10_000) | None = None
    goal_amount: int | None = Field(None, gt=0, le=MAX_GOAL)
    category: OptText(50) = None
    region: OptText(100) = None
    start_date: date | None = None
    end_date: date | None = None
    needed_items: list[NeededItemIn] | None = Field(None, max_length=MAX_ITEMS)
    is_featured: bool | None = None

    @field_validator("needed_items")
    @classmethod
    def _unique_items(cls, v):
        return _check_items(v)


class CloseIn(BaseModel):
    reason: Text(1000)


class SortBy(str, Enum):
    NEWEST = "newest"
    ENDING_SOON = "ending_soon"
    NEAR_GOAL = "near_goal"


# --- Response -----------------------------------------------------------------


class NeededItemOut(BaseModel):
    """Hiện vật cần + tiến độ (BR-D08: tách "đã cam kết" và "đã nhận")."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    unit: str
    quantity: int
    pledged_quantity: int = Field(description="Đã cam kết (không tính cam kết đã huỷ)")
    received_quantity: int = Field(description="Đã nhận thực tế (received + delivered)")

    @computed_field(description="Còn thiếu = cần − đã nhận (không âm)")
    @property
    def remaining_quantity(self) -> int:
        return max(self.quantity - self.received_quantity, 0)


class CampaignOut(BaseModel):
    """Thông tin công khai. KHÔNG có profile_id hay bất kỳ dữ liệu hồ sơ nào."""

    id: int
    title: str
    description: str
    category: str | None
    region: str | None
    goal_amount: int
    raised_amount: int
    progress_percent: float = Field(description="Có thể > 100 (QĐ3b)")
    start_date: date
    end_date: date
    days_left: int | None = Field(description="None khi đã đóng")
    status: CampaignStatus = Field(description="Đã tính hết hạn → closed (QĐ3a)")
    is_accepting_donations: bool
    is_featured: bool
    cover_url: str | None
    needed_items: list[NeededItemOut]
    published_at: datetime | None
    closed_at: datetime | None
    closed_reason: str | None


class CampaignAdminOut(CampaignOut):
    profile_id: int
    stored_status: CampaignStatus = Field(description="Trạng thái lưu trong DB")
    created_by: int
    created_at: datetime
    updated_at: datetime


class EligibleProfileOut(BaseModel):
    """Hồ sơ đã duyệt, chưa có chiến dịch mở – để Admin chọn (UC05 bước 2)."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    full_name: str | None
    support_needs: str | None


class FilterOptionsOut(BaseModel):
    """Giá trị cho ô lọc ở trang danh sách (S-C02) – lấy từ chiến dịch công khai."""

    categories: list[str]
    regions: list[str]


class StatsOut(BaseModel):
    """Số liệu tổng trên trang chủ (S-C01) – chỉ tính chiến dịch công khai/đã đóng."""

    total_raised: int = Field(description="Tổng tiền đã xác nhận (BR-C06)")
    campaigns: int = Field(description="Số chiến dịch đã công khai (kể cả đã kết thúc)")
    active_campaigns: int = Field(description="Đang nhận quyên góp")
    items_received: int = Field(description="Tổng số hiện vật đã nhận (mọi đơn vị)")
