"""Quyên góp tiền qua sandbox (UC06) và hiện vật (UC07).

- `donations`: một lần quyên góp; `pending → confirmed | failed` (BR-D01), không quay lại.
- `payment_callbacks`: nhật ký mọi callback nhận được (kể cả sai chữ ký, trùng) để đối soát.
- `in_kind_pledges`: cam kết hiện vật; `pledged → received → delivered`, `pledged → cancelled`
  (BR-D07). Lưu cả số cam kết và số thực nhận (BR-D09).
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
    Integer,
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


# --- Hiện vật (UC07) ------------------------------------------------------------


class InKindStatus(str, enum.Enum):
    PLEDGED = "pledged"  # đã cam kết, chưa gửi tới
    RECEIVED = "received"  # Admin đã tiếp nhận (kèm số thực nhận)
    DELIVERED = "delivered"  # đã bàn giao cho người nhận (kèm minh chứng)
    CANCELLED = "cancelled"


class DeliveryMethod(str, enum.Enum):
    DROP_OFF = "drop_off"  # mang đến điểm tiếp nhận
    POST = "post"  # gửi bưu điện / chuyển phát


class InKindPledge(TimestampMixin, Base):
    __tablename__ = "in_kind_pledges"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    campaign_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("campaigns.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    # Danh sách hiện vật chỉ sửa được khi chiến dịch còn nháp (chưa có cam kết) → RESTRICT
    item_id: Mapped[int] = mapped_column(
        BigInteger,
        ForeignKey("campaign_needed_items.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    donor_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("users.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    quantity: Mapped[int] = mapped_column(Integer, nullable=False)  # số cam kết
    delivery_method: Mapped[DeliveryMethod] = mapped_column(
        Enum(
            DeliveryMethod,
            name="delivery_method",
            values_callable=lambda e: [m.value for m in e],
        ),
        nullable=False,
    )
    expected_date: Mapped[date] = mapped_column(Date, nullable=False)
    note: Mapped[str | None] = mapped_column(String(500))

    status: Mapped[InKindStatus] = mapped_column(
        Enum(
            InKindStatus,
            name="in_kind_status",
            values_callable=lambda e: [m.value for m in e],
        ),
        nullable=False,
        server_default=InKindStatus.PLEDGED.value,
        index=True,
    )

    received_quantity: Mapped[int | None] = mapped_column(Integer)  # BR-D09
    received_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    received_by: Mapped[int | None] = mapped_column(
        BigInteger, ForeignKey("users.id", ondelete="RESTRICT")
    )
    received_note: Mapped[str | None] = mapped_column(String(500))

    delivered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    delivered_by: Mapped[int | None] = mapped_column(
        BigInteger, ForeignKey("users.id", ondelete="RESTRICT")
    )
    delivery_proof: Mapped[str | None] = mapped_column(String(255))  # file lưu trong uploads
    delivery_proof_name: Mapped[str | None] = mapped_column(String(255))
    delivery_note: Mapped[str | None] = mapped_column(String(500))

    cancelled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    cancelled_by: Mapped[int | None] = mapped_column(
        BigInteger, ForeignKey("users.id", ondelete="RESTRICT")
    )
    cancel_reason: Mapped[str | None] = mapped_column(String(500))

    __table_args__ = (
        CheckConstraint("quantity > 0", name="quantity_positive"),
        CheckConstraint("received_quantity > 0", name="received_quantity_positive"),
        # Ràng buộc trạng thái ↔ dữ liệu bắt buộc (BR-D09, BR-D10) ngay ở DB
        CheckConstraint(
            "status NOT IN ('received', 'delivered') OR received_quantity IS NOT NULL",
            name="received_has_quantity",
        ),
        CheckConstraint(
            "status <> 'delivered' OR delivery_proof IS NOT NULL", name="delivered_has_proof"
        ),
    )
