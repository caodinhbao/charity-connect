"""API quyên góp hiện vật – prefix `/api/v1/in-kind` (UC07)."""

from fastapi import APIRouter, Depends, File, Form, Query, Request, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.pagination import Page, PageParams
from app.modules.audit.service import client_ip
from app.modules.auth.dependencies import get_current_user, require_admin
from app.modules.auth.models import User, UserRole
from app.modules.donations import in_kind_service as service
from app.modules.donations.in_kind_schemas import (
    AdminCancelIn,
    AdminPledgeOut,
    CancelIn,
    PledgeCreate,
    PledgeOut,
    ReceiveIn,
)
from app.modules.donations.models import InKindStatus

router = APIRouter()

_TRANSITION = {409: {"description": "`invalid_status_transition` – sai thứ tự trạng thái"}}
_NOT_FOUND = {404: {"description": "Không có hoặc không phải cam kết của bạn"}}
_PROOF_TYPES = {".pdf": "application/pdf", ".png": "image/png", ".jpg": "image/jpeg"}


def _out(db: Session, p, user: User) -> PledgeOut:
    return service.to_admin_out(db, p) if user.role == UserRole.ADMIN else service.to_out(db, p)


@router.post(
    "",
    response_model=PledgeOut,
    status_code=status.HTTP_201_CREATED,
    summary="Cam kết quyên góp hiện vật (pledged) – trả kèm hướng dẫn gửi hàng",
    responses={
        400: {"description": "`item_not_in_campaign`, `invalid_expected_date`"},
        409: {"description": "`campaign_not_accepting`"},
        422: {"description": "Số lượng ≤ 0 hoặc không phải số nguyên"},
    },
)
def create_pledge(
    data: PledgeCreate,
    request: Request,
    user: User = Depends(get_current_user),  # QĐ1
    db: Session = Depends(get_db),
):
    return service.to_out(db, service.create_pledge(db, user, data, client_ip(request)))


@router.get("/me", response_model=Page[PledgeOut], summary="Cam kết hiện vật của tôi")
def my_pledges(
    params: PageParams = Depends(),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return service.list_mine(db, user, params)


@router.get(
    "",
    response_model=Page[AdminPledgeOut],
    summary="[Admin] Danh sách cam kết, lọc theo chiến dịch / món / trạng thái / quá hạn",
)
def list_pledges(
    campaign_id: int | None = Query(None),
    item_id: int | None = Query(None),
    status: InKindStatus | None = Query(None),
    overdue: bool | None = Query(None, description="true: chỉ cam kết quá hạn chưa gửi"),
    params: PageParams = Depends(),
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return service.list_all(
        db, params, campaign_id=campaign_id, item_id=item_id, status=status, overdue=overdue
    )


@router.get(
    "/{pledge_id}",
    response_model=PledgeOut | AdminPledgeOut,
    summary="Chi tiết cam kết (người cam kết hoặc Admin)",
    responses=_NOT_FOUND,
)
def get_pledge(
    pledge_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return _out(db, service.get_for_view(db, pledge_id, user), user)


@router.post(
    "/{pledge_id}/cancel",
    response_model=PledgeOut,
    summary="Nhà hảo tâm huỷ cam kết của mình (chỉ khi còn pledged)",
    responses=_NOT_FOUND | _TRANSITION,
)
def cancel_pledge(
    pledge_id: int,
    request: Request,
    data: CancelIn | None = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    reason = data.reason if data else None
    p = service.cancel_by_donor(db, user, pledge_id, reason, client_ip(request))
    return service.to_out(db, p)


@router.post(
    "/{pledge_id}/admin-cancel",
    response_model=AdminPledgeOut,
    summary="[Admin] Huỷ cam kết quá hạn chưa gửi, bắt buộc lý do",
    responses=_TRANSITION | {409: {"description": "`pledge_not_overdue`, `invalid_status_transition`"}},
)
def admin_cancel(
    pledge_id: int,
    data: AdminCancelIn,
    request: Request,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    p = service.cancel_overdue(db, admin, pledge_id, data.reason, client_ip(request))
    return service.to_admin_out(db, p)


@router.post(
    "/{pledge_id}/receive",
    response_model=AdminPledgeOut,
    summary="[Admin] Xác nhận đã tiếp nhận, nhập số lượng thực nhận",
    responses=_TRANSITION,
)
def receive(
    pledge_id: int,
    data: ReceiveIn,
    request: Request,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return service.to_admin_out(db, service.receive(db, admin, pledge_id, data, client_ip(request)))


@router.post(
    "/{pledge_id}/deliver",
    response_model=AdminPledgeOut,
    summary="[Admin] Xác nhận đã bàn giao – bắt buộc ảnh/biên bản (JPG, PNG, PDF)",
    responses=_TRANSITION | {400: {"description": "`proof_required`, `file_type_not_allowed`, `file_too_large`"}},
)
def deliver(
    pledge_id: int,
    request: Request,
    file: UploadFile | None = File(None, description="Ảnh hoặc biên bản bàn giao"),
    note: str | None = Form(None, max_length=500),
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    p = service.deliver(db, admin, pledge_id, file, note, client_ip(request))
    return service.to_admin_out(db, p)


@router.get(
    "/{pledge_id}/proof",
    response_class=FileResponse,
    summary="Tải minh chứng bàn giao (người cam kết hoặc Admin)",
    responses=_NOT_FOUND,
)
def download_proof(
    pledge_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    path, name = service.get_proof(db, pledge_id, user)
    return FileResponse(
        path,
        media_type=_PROOF_TYPES.get(path.suffix, "application/octet-stream"),
        filename=name,
        content_disposition_type="attachment",
        headers={"X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store"},
    )
