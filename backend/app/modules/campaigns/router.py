from fastapi import APIRouter, Depends, File, Query, Request, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.pagination import Page, PageParams
from app.modules.audit.service import client_ip
from app.modules.auth.dependencies import get_optional_user, require_admin
from app.modules.auth.models import User
from app.modules.campaigns import service
from app.modules.campaigns.models import CampaignStatus
from app.modules.campaigns.schemas import (
    CampaignAdminOut,
    CampaignCreate,
    CampaignOut,
    CampaignUpdate,
    CloseIn,
    EligibleProfileOut,
    FilterOptionsOut,
    StatsOut,
    SortBy,
)

router = APIRouter()

_409 = {409: {"description": "`invalid_status_transition`, `campaign_closed`, …"}}


def _out(c, user: User | None):
    return service.to_out(c, admin=service._is_admin(user))


# --- Công khai (khách xem được; Admin thấy thêm bản nháp) -----------------------


@router.get(
    "",
    response_model=Page[CampaignAdminOut] | Page[CampaignOut],
    summary="Danh sách chiến dịch: tìm, lọc, sắp xếp, phân trang",
    description="Khách chỉ thấy `published`, `closed`. Admin thấy cả `draft` và `profile_id`.",
)
def list_campaigns(
    q: str | None = Query(None, max_length=100, description="Tìm theo tiêu đề"),
    category: str | None = Query(None, max_length=50),
    region: str | None = Query(None, max_length=100),
    status: CampaignStatus | None = Query(None, description="Theo trạng thái hiển thị"),
    featured: bool | None = Query(None, description="Chỉ chiến dịch nổi bật (trang chủ)"),
    sort: SortBy = Query(SortBy.NEWEST),
    params: PageParams = Depends(),
    user: User | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    return service.list_campaigns(
        db, user, params, q=q, category=category, region=region,
        status=status, featured=featured, sort=sort,
    )


@router.get("/stats", response_model=StatsOut, summary="Số liệu tổng cho trang chủ")
def home_stats(db: Session = Depends(get_db)):
    return service.home_stats(db)


@router.get(
    "/featured",
    response_model=list[CampaignOut],
    summary="Tối đa 6 chiến dịch nổi bật: Admin đánh dấu trước, rồi gần đạt mục tiêu",
)
def featured(db: Session = Depends(get_db)):
    return service.featured_campaigns(db)


@router.get(
    "/filters",
    response_model=FilterOptionsOut,
    summary="Danh mục, khu vực đang có (cho ô lọc ở trang danh sách)",
)
def filter_options(db: Session = Depends(get_db)):
    return service.filter_options(db)


@router.get(
    "/eligible-profiles",
    response_model=list[EligibleProfileOut],
    summary="[Admin] Hồ sơ đã duyệt chưa có chiến dịch mở",
)
def eligible_profiles(_: User = Depends(require_admin), db: Session = Depends(get_db)):
    return service.list_eligible_profiles(db)


@router.get(
    "/{campaign_id}",
    response_model=CampaignAdminOut | CampaignOut,
    summary="Chi tiết chiến dịch",
    responses={404: {"description": "Không tồn tại hoặc là bản nháp (với khách)"}},
)
def get_campaign(
    campaign_id: int,
    user: User | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    return _out(service.get_visible(db, campaign_id, user), user)


@router.get("/{campaign_id}/cover", response_class=FileResponse, summary="Ảnh bìa")
def get_cover(
    campaign_id: int,
    user: User | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    path, media_type = service.get_cover(db, campaign_id, user)
    return FileResponse(path, media_type=media_type,
                        headers={"X-Content-Type-Options": "nosniff"})


# --- Admin ----------------------------------------------------------------------


@router.post(
    "",
    response_model=CampaignAdminOut,
    status_code=status.HTTP_201_CREATED,
    summary="[Admin] Tạo chiến dịch nháp từ hồ sơ đã duyệt",
    responses={
        409: {"description": "`profile_not_approved`, `campaign_already_open`"},
        400: {"description": "`end_date_in_past`"},
    },
)
def create_campaign(
    data: CampaignCreate,
    request: Request,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return _out(service.create_campaign(db, admin, data, client_ip(request)), admin)


@router.patch(
    "/{campaign_id}",
    response_model=CampaignAdminOut,
    summary="[Admin] Sửa chiến dịch (đã công khai: chỉ description, is_featured)",
    responses={409: {"description": "`campaign_field_locked`, `campaign_closed`"}},
)
def update_campaign(
    campaign_id: int,
    data: CampaignUpdate,
    request: Request,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return _out(service.update_campaign(db, campaign_id, admin, data, client_ip(request)), admin)


@router.post(
    "/{campaign_id}/publish",
    response_model=CampaignAdminOut,
    summary="[Admin] Công khai: draft → published",
    responses=_409,
)
def publish_campaign(
    campaign_id: int,
    request: Request,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return _out(service.publish_campaign(db, campaign_id, admin, client_ip(request)), admin)


@router.post(
    "/{campaign_id}/close",
    response_model=CampaignAdminOut,
    summary="[Admin] Đóng sớm kèm lý do: published → closed",
    responses=_409,
)
def close_campaign(
    campaign_id: int,
    data: CloseIn,
    request: Request,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    c = service.close_campaign(db, campaign_id, admin, data.reason, client_ip(request))
    return _out(c, admin)


@router.put(
    "/{campaign_id}/cover",
    response_model=CampaignAdminOut,
    summary="[Admin] Tải ảnh bìa (JPG/PNG), thay ảnh cũ",
    responses={400: {"description": "`file_type_not_allowed`, `file_too_large`"}, **_409},
)
def set_cover(
    campaign_id: int,
    request: Request,
    file: UploadFile = File(...),
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return _out(service.set_cover(db, campaign_id, admin, file, client_ip(request)), admin)
