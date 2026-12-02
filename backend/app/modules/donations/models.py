"""Quyên góp tiền qua sandbox (UC06).

- `donations`: một lần quyên góp; `pending → confirmed | failed` (BR-D01), không quay lại.
- `payment_callbacks`: nhật ký mọi callback nhận được (kể cả sai chữ ký, trùng) để đối soát.
"""

import enum
from datetime import datetime

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    DateTime,
    Enum,
    ForeignKey,
    String,
    UniqueConstraint,
    false,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base
from app.core.models import TimestampMixin

MIN_AMOUNT = 10_000  # BR-D03


class DonationStatus(str, enum.Enum):
    PENDING = "pending"
    CONFIRMED = "confirmed"
    FAILED = "failed"


class Donation(TimestampMixin, Base):
    __tablename__ = "donations"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    campaign_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("campaigns.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    # BR-D06: ẩn danh vẫn lưu người quyên góp
    donor_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("users.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    amount: Mapped[int] = mapped_column(BigInteger, nullable=False)  # VND
    message: Mapped[str | None] = mapped_column(String(200))
    is_anonymous: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=false())

    status: Mapped[DonationStatus] = mapped_column(
        Enum(
            DonationStatus,
            name="donation_status",
            values_callable=lambda e: [m.value for m in e],
        ),
        nullable=False,
        server_default=DonationStatus.PENDING.value,
        index=True,
    )
    # Client sinh cho mỗi lần bấm "Thanh toán"; gửi lại cùng key → trả giao dịch cũ (BR-D02)
    idempotency_key: Mapped[str] = mapped_column(String(64), nullable=False)
    # Mã tham chiếu gửi sang cổng thanh toán (ngẫu nhiên, không đoán được)
    payment_ref: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)

    confirmed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    failed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    __table_args__ = (
        CheckConstraint(f"amount >= {MIN_AMOUNT}", name="amount_min"),
        # Key chỉ duy nhất trong phạm vi một người: người khác dùng trùng key không lấy được
        # giao dịch của nhau
        UniqueConstraint("donor_id", "idempotency_key"),
    )


class CallbackOutcome(str, enum.Enum):
    APPLIED = "applied"  # đã đổi trạng thái giao dịch
    DUPLICATE = "duplicate"  # giao dịch đã xử lý trước đó → bỏ qua
    REJECTED = "rejected"  # sai chữ ký / sai số tiền / không tìm thấy


class PaymentCallback(Base):
    __tablename__ = "payment_callbacks"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    donation_id: Mapped[int | None] = mapped_column(
        BigInteger, ForeignKey("donations.id", ondelete="RESTRICT"), index=True
    )
    payment_ref: Mapped[str | None] = mapped_column(String(64))
    payload: Mapped[dict | None] = mapped_column(JSONB)
    signature_valid: Mapped[bool] = mapped_column(Boolean, nullable=False)
    outcome: Mapped[CallbackOutcome] = mapped_column(
        Enum(
            CallbackOutcome,
            name="callback_outcome",
            values_callable=lambda e: [m.value for m in e],
        ),
        nullable=False,
    )
    reason: Mapped[str | None] = mapped_column(String(100))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
