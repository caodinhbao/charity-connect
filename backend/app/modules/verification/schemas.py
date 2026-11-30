from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.modules.profiles.models import ProfileStatus
from app.modules.profiles.schemas import ProfileOut, ProfileSummary
from app.modules.verification.models import NOTE_REQUIRED, Decision


class DecisionIn(BaseModel):
    decision: Decision
    note: str | None = Field(
        None, max_length=2000, description="Lý do / ghi chú; bắt buộc khi reject, request_info"
    )

    @field_validator("note", mode="before")
    @classmethod
    def _strip(cls, v):
        return (v.strip() or None) if isinstance(v, str) else v

    @model_validator(mode="after")
    def _note_required(self) -> "DecisionIn":
        if self.decision in NOTE_REQUIRED and not self.note:
            raise ValueError("Phải ghi lý do khi từ chối hoặc yêu cầu bổ sung")
        return self


class DecisionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    profile_id: int
    admin_id: int
    decision: Decision
    from_status: ProfileStatus
    to_status: ProfileStatus
    note: str | None
    created_at: datetime


class ReviewItem(ProfileSummary):
    """Dòng trong danh sách hồ sơ của Admin (WF05)."""

    owner_id: int


class ReviewDetail(ProfileOut):
    decisions: list[DecisionOut]
