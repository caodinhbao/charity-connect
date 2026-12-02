"""Chiến dịch gây quỹ (UC05).

Chiến dịch chỉ chứa thông tin **công khai**; dữ liệu riêng tư nằm ở hồ sơ (`profile_id`)
và không bao giờ được trả qua API chiến dịch (BR-C05, FR-CAM-10).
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
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    false,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.db import Base
from app.core.models import TimestampMixin


class CampaignStatus(str, enum.Enum):
    DRAFT = "draft"
    PUBLISHED = "published"
    CLOSED = "closed"


class Campaign(TimestampMixin, Base):
    __tablename__ = "campaigns"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    profile_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("beneficiary_profiles.id", ondelete="RESTRICT"), nullable=False,
        index=True,
    )
    created_by: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )

    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)  # mô tả công khai
    category: Mapped[str | None] = mapped_column(String(50), index=True)
    region: Mapped[str | None] = mapped_column(String(100), index=True)

    # Tiền: số nguyên VND (NFR-DAT-01)
    goal_amount: Mapped[int] = mapped_column(BigInteger, nullable=False)
    # Tổng giao dịch `confirmed` – chỉ module donations cộng, cùng transaction xác nhận (NFR-DAT-02)
    raised_amount: Mapped[int] = mapped_column(
        BigInteger, nullable=False, server_default=text("0")
    )

    start_date: Mapped[date] = mapped_column(Date, nullable=False)
    end_date: Mapped[date] = mapped_column(Date, nullable=False)

    # Trạng thái lưu trong DB; "quá end_date → closed" được tính khi đọc (QĐ3a), xem service
    status: Mapped[CampaignStatus] = mapped_column(
        Enum(
            CampaignStatus,
            name="campaign_status",
            values_callable=lambda e: [m.value for m in e],
        ),
        nullable=False,
        server_default=CampaignStatus.DRAFT.value,
        index=True,
    )
    is_featured: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=false())
    cover_image: Mapped[str | None] = mapped_column(String(100))  # tên file trong UPLOAD_DIR

    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    closed_reason: Mapped[str | None] = mapped_column(Text)

    needed_items: Mapped[list["CampaignNeededItem"]] = relationship(
        back_populates="campaign",
        order_by="CampaignNeededItem.id",
        cascade="all, delete-orphan",
    )

    __table_args__ = (
        CheckConstraint("goal_amount > 0", name="goal_positive"),
        CheckConstraint("raised_amount >= 0", name="raised_not_negative"),
        CheckConstraint("end_date > start_date", name="end_after_start"),
        # BR-C01: một hồ sơ tối đa 1 chiến dịch đang mở (nháp hoặc đang công khai)
        Index(
            "uq_campaigns_open_profile",
            "profile_id",
            unique=True,
            postgresql_where=text("status IN ('draft', 'published')"),
        ),
    )


class CampaignNeededItem(Base):
    """Hiện vật chiến dịch cần (tên, đơn vị, số lượng) + tiến độ (D02, BR-D08).

    `pledged_quantity`: tổng số đã cam kết (không tính cam kết đã huỷ).
    `received_quantity`: tổng số thực nhận (chỉ cam kết `received`/`delivered`).
    Hai số này do module donations cập nhật qua `service.adjust_item_progress`.
    """

    __tablename__ = "campaign_needed_items"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    campaign_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("campaigns.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    unit: Mapped[str] = mapped_column(String(30), nullable=False)
    quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    pledged_quantity: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")
    received_quantity: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")

    campaign: Mapped[Campaign] = relationship(back_populates="needed_items")

    __table_args__ = (
        CheckConstraint("quantity > 0", name="quantity_positive"),
        CheckConstraint("pledged_quantity >= 0", name="pledged_non_negative"),
        CheckConstraint("received_quantity >= 0", name="received_non_negative"),
        UniqueConstraint("campaign_id", "name"),
    )
