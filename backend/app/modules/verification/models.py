"""Lịch sử quyết định xác minh hồ sơ (UC03 – "Lịch sử xác minh được ghi nhận").

Mỗi lần Admin duyệt / từ chối / yêu cầu bổ sung thêm một dòng; không sửa, không xoá.
Audit log vẫn được ghi song song (FR-AUD); bảng này phục vụ hiển thị lịch sử cho Admin.
"""

import enum
from datetime import datetime

from sqlalchemy import BigInteger, DateTime, Enum, ForeignKey, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base
from app.modules.profiles.models import ProfileStatus


class Decision(str, enum.Enum):
    APPROVE = "approve"
    REJECT = "reject"
    REQUEST_INFO = "request_info"


# Quyết định → trạng thái hồ sơ sau khi quyết định
DECISION_RESULT = {
    Decision.APPROVE: ProfileStatus.APPROVED,
    Decision.REJECT: ProfileStatus.REJECTED,
    Decision.REQUEST_INFO: ProfileStatus.NEED_MORE_INFO,
}

# Quyết định bắt buộc ghi lý do (scope-mvp: "Khi từ chối hoặc yêu cầu bổ sung phải ghi lý do")
NOTE_REQUIRED = frozenset({Decision.REJECT, Decision.REQUEST_INFO})

_status_enum = Enum(
    ProfileStatus,
    name="profile_status",
    values_callable=lambda e: [m.value for m in e],
    create_type=False,  # kiểu enum đã được tạo cùng bảng beneficiary_profiles
)


class VerificationDecision(Base):
    __tablename__ = "verification_decisions"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    profile_id: Mapped[int] = mapped_column(
        BigInteger,
        ForeignKey("beneficiary_profiles.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    admin_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    decision: Mapped[Decision] = mapped_column(
        Enum(
            Decision,
            name="verification_decision",
            values_callable=lambda e: [m.value for m in e],
        ),
        nullable=False,
    )
    from_status: Mapped[ProfileStatus] = mapped_column(_status_enum, nullable=False)
    to_status: Mapped[ProfileStatus] = mapped_column(_status_enum, nullable=False)
    note: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
