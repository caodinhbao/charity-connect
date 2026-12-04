"""Schema thu chi công khai + quản lý khoản chi (UC04, D04)."""

import datetime as dt
from datetime import date, datetime
from enum import Enum

from pydantic import BaseModel, Field

from app.modules.campaigns.models import CampaignStatus
from app.modules.campaigns.schemas import Text
from app.modules.finance.models import ExpenseStatus

MAX_EXPENSE = 100_000_000_000  # chặn số nhập nhầm, cùng mức trần mục tiêu chiến dịch


class EntryType(str, Enum):
    INCOME = "income"
    EXPENSE = "expense"


class CampaignBrief(BaseModel):
    id: int
    title: str
    status: CampaignStatus
    goal_amount: int
    raised_amount: int = Field(description="Đã nhận – chỉ giao dịch đã xác nhận")
    progress_percent: float


class FinanceTotals(BaseModel):
    total_income: int = Field(description="Tổng thu: chỉ giao dịch quyên góp đã xác nhận (pending/failed không tính)")
    total_expense: int = Field(description="Tổng chi: khoản chi đã ghi nhận (không tính khoản đã huỷ)")
    balance: int = Field(description="Số dư theo báo cáo = tổng thu − tổng chi")
    income_count: int
    expense_count: int


class FinanceSummary(FinanceTotals):
    """Tổng hợp theo bộ lọc. Có `campaign` khi lọc theo một chiến dịch."""

    campaign: CampaignBrief | None = None
    date_from: date | None = None
    date_to: date | None = None


class CampaignFinance(FinanceTotals):
    """Một dòng trong bảng thu chi theo chiến dịch (không lọc thời gian)."""

    campaign: CampaignBrief


class LedgerEntry(BaseModel):
    """Một dòng trong danh sách thu chi công khai (WF06)."""

    type: EntryType
    ref: str = Field(description='Mã đối soát: "GD-<id>" (khoản thu) / "CHI-<id>" (khoản chi)')
    date: dt.date = Field(description="Ngày xác nhận (thu) / ngày chi (chi), giờ Việt Nam")
    campaign_id: int
    campaign_title: str
    description: str
    amount: int
    category: str | None = None
    payee: str | None = None
    receipt_url: str | None = Field(None, description="Chỉ khi chứng từ được phép công khai")


class ExpenseOut(BaseModel):
    """Khoản chi – góc nhìn Admin (gồm cả khoản đã huỷ, chứng từ chưa công khai)."""

    id: int
    ref: str
    campaign_id: int
    campaign_title: str | None
    amount: int
    spent_on: date
    description: str
    category: str | None
    payee: str | None
    receipt_name: str
    receipt_public: bool
    receipt_url: str = Field(description="Admin luôn tải được (cần token)")
    status: ExpenseStatus
    created_by: int
    created_by_name: str | None
    created_at: datetime
    voided_at: datetime | None
    voided_by: int | None
    void_reason: str | None


class VoidIn(BaseModel):
    reason: Text(500)


class ReceiptVisibilityIn(BaseModel):
    public: bool
