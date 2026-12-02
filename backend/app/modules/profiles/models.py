"""Hồ sơ hoàn cảnh và file minh chứng.

Toàn bộ nội dung hồ sơ là **dữ liệu riêng tư** (BR-C05, NFR-SEC-05): chỉ chủ hồ sơ và
Admin được xem; không đưa vào chiến dịch công khai, kho vector, prompt LLM hay log.
"""

import enum
from datetime import datetime

from sqlalchemy import (
    BigInteger,
    DateTime,
    Enum,
    ForeignKey,
    Integer,
    String,
    Text,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.db import Base
from app.core.models import TimestampMixin


class ProfileStatus(str, enum.Enum):
    DRAFT = "draft"  # đang soạn, chưa gửi
    SUBMITTED = "submitted"  # đã gửi, chờ Admin xác minh
    NEED_MORE_INFO = "need_more_info"  # Admin yêu cầu bổ sung → chủ hồ sơ sửa và gửi lại
    APPROVED = "approved"  # đã duyệt → được tạo chiến dịch (C05)
    REJECTED = "rejected"  # bị từ chối, có lý do


# Trạng thái chủ hồ sơ còn được sửa nội dung / thêm-xoá minh chứng
EDITABLE_STATUSES = frozenset({ProfileStatus.DRAFT, ProfileStatus.NEED_MORE_INFO})


class BeneficiaryProfile(TimestampMixin, Base):
    __tablename__ = "beneficiary_profiles"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    owner_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("users.id", ondelete="RESTRICT"), nullable=False, index=True
    )

    # Bản nháp được phép thiếu; khi gửi (submit) mới bắt buộc đủ các trường.
    full_name: Mapped[str | None] = mapped_column(String(150))
    phone: Mapped[str | None] = mapped_column(String(20))
    address: Mapped[str | None] = mapped_column(String(255))
    situation: Mapped[str | None] = mapped_column(Text)  # mô tả hoàn cảnh
    support_needs: Mapped[str | None] = mapped_column(Text)  # nhu cầu hỗ trợ

    status: Mapped[ProfileStatus] = mapped_column(
        Enum(
            ProfileStatus,
            name="profile_status",
            values_callable=lambda e: [m.value for m in e],
        ),
        nullable=False,
        server_default=ProfileStatus.DRAFT.value,
        index=True,
    )
    # Lý do Admin ghi khi yêu cầu bổ sung / từ chối – hiện cho chủ hồ sơ (do C03 cập nhật)
    review_note: Mapped[str | None] = mapped_column(Text)
    submitted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    documents: Mapped[list["ProfileDocument"]] = relationship(
        back_populates="profile",
        order_by="ProfileDocument.id",
        cascade="all, delete-orphan",
    )


class ProfileDocument(Base):
    """File minh chứng. File nằm trong thư mục upload, chỉ tải qua API có kiểm tra quyền."""

    __tablename__ = "profile_documents"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    profile_id: Mapped[int] = mapped_column(
        BigInteger,
        ForeignKey("beneficiary_profiles.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    original_name: Mapped[str] = mapped_column(String(255), nullable=False)
    stored_name: Mapped[str] = mapped_column(String(100), nullable=False, unique=True)
    content_type: Mapped[str] = mapped_column(String(100), nullable=False)
    size_bytes: Mapped[int] = mapped_column(Integer, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    profile: Mapped[BeneficiaryProfile] = relationship(back_populates="documents")
