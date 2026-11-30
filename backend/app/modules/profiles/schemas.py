from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field, StringConstraints

from app.modules.profiles.models import ProfileStatus


def _blank_to_none(value):
    # "  " → None, để bản nháp xoá được một trường bằng cách gửi chuỗi rỗng
    if isinstance(value, str):
        value = value.strip()
        return value or None
    return value


def _optional(**constraints):
    # Ràng buộc chỉ áp lên chuỗi; None (kể cả chuỗi trắng đã đổi thành None) bỏ qua
    return Annotated[
        Annotated[str, StringConstraints(**constraints)] | None,
        BeforeValidator(_blank_to_none),
    ]


def _text(max_length: int):
    return _optional(max_length=max_length)


class ProfileIn(BaseModel):
    """Tạo/sửa hồ sơ. Mọi trường tuỳ chọn (lưu nháp); đủ trường mới gửi được."""

    full_name: _text(150) = None
    phone: _optional(pattern=r"^\+?[0-9 ]{8,20}$") = None
    address: _text(255) = None
    situation: _text(5000) = Field(None, description="Mô tả hoàn cảnh")
    support_needs: _text(2000) = Field(None, description="Nhu cầu hỗ trợ")


# Trường bắt buộc khi gửi hồ sơ (WF03: các ô có dấu *)
REQUIRED_ON_SUBMIT = ("full_name", "phone", "address", "situation", "support_needs")


class DocumentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    original_name: str
    content_type: str
    size_bytes: int
    created_at: datetime


class ProfileSummary(BaseModel):
    """Dòng trong danh sách "Hồ sơ của tôi"."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    full_name: str | None
    status: ProfileStatus
    submitted_at: datetime | None
    created_at: datetime
    updated_at: datetime


class ProfileOut(ProfileSummary):
    owner_id: int
    phone: str | None
    address: str | None
    situation: str | None
    support_needs: str | None
    review_note: str | None
    documents: list[DocumentOut]
