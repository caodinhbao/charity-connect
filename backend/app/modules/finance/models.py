"""Khoản chi của chiến dịch (UC04, D04).

- Ghi nhận một lần, KHÔNG sửa, KHÔNG xoá ("không sửa/xoá tuỳ tiện lịch sử tài chính").
  Ghi sai → Admin huỷ (`voided`) kèm lý do rồi ghi khoản mới; khoản đã huỷ vẫn lưu để đối soát.
- Bắt buộc chứng từ (hoá đơn, biên nhận…). Chứng từ có thể chứa thông tin cá nhân → chỉ công khai
  khi Admin chọn `receipt_public`.
- DB có trigger chặn sửa/xoá (lớp bảo vệ cuối, kể cả khi sửa DB trực tiếp).
"""

import enum
from datetime import date, datetime

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    Enum,
    ForeignKey,
    String,
    false,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base
from app.core.models import TimestampMixin


class ExpenseStatus(str, enum.Enum):
    RECORDED = "recorded"  # đã ghi nhận, tính vào tổng chi
    VOIDED = "voided"  # đã huỷ (ghi sai), không tính, vẫn lưu


class Expense(TimestampMixin, Base):
    __tablename__ = "expenses"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    campaign_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("campaigns.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    amount: Mapped[int] = mapped_column(BigInteger, nullable=False)  # VND (NFR-DAT-01)
    spent_on: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    description: Mapped[str] = mapped_column(String(500), nullable=False)  # nội dung công khai
    category: Mapped[str | None] = mapped_column(String(50))
    # Đơn vị nhận tiền (bệnh viện, cửa hàng…) – công khai; không ghi tên/số TK cá nhân
    payee: Mapped[str | None] = mapped_column(String(200))

    receipt: Mapped[str] = mapped_column(String(255), nullable=False)  # tên lưu trong uploads
    receipt_name: Mapped[str] = mapped_column(String(255), nullable=False)
    receipt_public: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=false())

    status: Mapped[ExpenseStatus] = mapped_column(
        Enum(ExpenseStatus, name="expense_status", values_callable=lambda e: [m.value for m in e]),
        nullable=False,
        server_default=ExpenseStatus.RECORDED.value,
        index=True,
    )
    created_by: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    voided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    voided_by: Mapped[int | None] = mapped_column(BigInteger, ForeignKey("users.id", ondelete="RESTRICT"))
    void_reason: Mapped[str | None] = mapped_column(String(500))

    __table_args__ = (
        CheckConstraint("amount > 0", name="amount_positive"),
        CheckConstraint(
            "status <> 'voided' OR (void_reason IS NOT NULL AND voided_at IS NOT NULL)",
            name="voided_has_reason",
        ),
    )
