"""API Admin xác minh hồ sơ. Mọi endpoint yêu cầu vai trò Admin (NFR-SEC-02)."""

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.pagination import Page, PageParams
from app.modules.audit.service import client_ip
from app.modules.auth.dependencies import require_admin
from app.modules.auth.models import User
from app.modules.profiles.models import ProfileStatus
from app.modules.verification import service
from app.modules.verification.schemas import DecisionIn, DecisionOut, ReviewDetail, ReviewItem

router = APIRouter(dependencies=[Depends(require_admin)])


@router.get(
    "/profiles",
    response_model=Page[ReviewItem],
    summary="Danh sách hồ sơ cần xác minh (không gồm bản nháp)",
)
def list_profiles(
    status: ProfileStatus | None = Query(None, description="Lọc trạng thái, ví dụ `submitted`"),
    q: str | None = Query(None, max_length=100, description="Tìm theo mã hồ sơ hoặc họ tên"),
    params: PageParams = Depends(),
    db: Session = Depends(get_db),
):
    return service.list_profiles(db, params, status, q)


@router.get(
    "/profiles/{profile_id}",
    response_model=ReviewDetail,
    summary="Chi tiết hồ sơ + lịch sử quyết định",
    responses={404: {"description": "Không tồn tại hoặc còn là bản nháp"}},
)
def get_profile(profile_id: int, db: Session = Depends(get_db)):
    return service.get_detail(db, profile_id)


@router.post(
    "/profiles/{profile_id}/decision",
    response_model=DecisionOut,
    summary="Duyệt / từ chối / yêu cầu bổ sung hồ sơ `submitted`",
    responses={
        409: {"description": "`profile_status_changed` – hồ sơ không còn ở `submitted`"},
        422: {"description": "Thiếu lý do khi `reject` / `request_info`"},
    },
)
def decide(
    profile_id: int,
    data: DecisionIn,
    request: Request,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return service.decide(db, profile_id, admin, data, client_ip(request))
