from fastapi import APIRouter, Depends, File, Request, Response, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.pagination import Page, PageParams
from app.modules.audit.service import client_ip
from app.modules.auth.dependencies import get_current_user
from app.modules.auth.models import User
from app.modules.profiles import service
from app.modules.profiles.schemas import DocumentOut, ProfileIn, ProfileOut, ProfileSummary

router = APIRouter()

_NOT_FOUND = {404: {"description": "Không tồn tại hoặc không phải hồ sơ của bạn"}}
_NOT_EDITABLE = {409: {"description": "`profile_not_editable` – hồ sơ đã gửi"}}


@router.post(
    "",
    response_model=ProfileOut,
    status_code=status.HTTP_201_CREATED,
    summary="Tạo hồ sơ (trạng thái draft)",
)
def create_profile(
    data: ProfileIn,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return service.create_profile(db, user, data, client_ip(request))


@router.get("", response_model=Page[ProfileSummary], summary="Hồ sơ của tôi")
def list_my_profiles(
    params: PageParams = Depends(),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return service.list_my_profiles(db, user, params)


@router.get(
    "/{profile_id}",
    response_model=ProfileOut,
    summary="Chi tiết hồ sơ (chủ hồ sơ hoặc Admin)",
    responses=_NOT_FOUND,
)
def get_profile(
    profile_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return service.get_for_view(db, profile_id, user)


@router.patch(
    "/{profile_id}",
    response_model=ProfileOut,
    summary="Sửa hồ sơ (draft / need_more_info). Chỉ gửi các trường cần đổi",
    responses={**_NOT_FOUND, **_NOT_EDITABLE},
)
def update_profile(
    profile_id: int,
    data: ProfileIn,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return service.update_profile(db, profile_id, user, data, client_ip(request))


@router.post(
    "/{profile_id}/submit",
    response_model=ProfileOut,
    summary="Gửi hồ sơ để Admin xác minh → submitted",
    responses={
        400: {"description": "`profile_incomplete`, `details.missing` = trường còn thiếu"},
        **_NOT_FOUND,
        **_NOT_EDITABLE,
    },
)
def submit_profile(
    profile_id: int,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return service.submit_profile(db, profile_id, user, client_ip(request))


@router.post(
    "/{profile_id}/documents",
    response_model=DocumentOut,
    status_code=status.HTTP_201_CREATED,
    summary="Tải lên minh chứng (JPG/PNG/PDF, tối đa MAX_UPLOAD_MB)",
    responses={
        400: {"description": "`file_too_large`, `file_type_not_allowed`, `file_empty`"},
        **_NOT_FOUND,
        409: {"description": "`profile_not_editable`, `too_many_documents`"},
    },
)
def upload_document(
    profile_id: int,
    request: Request,
    file: UploadFile = File(...),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return service.add_document(db, profile_id, user, file, client_ip(request))


@router.get(
    "/{profile_id}/documents/{document_id}",
    summary="Tải file minh chứng (chủ hồ sơ hoặc Admin)",
    response_class=FileResponse,
    responses=_NOT_FOUND,
)
def download_document(
    profile_id: int,
    document_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    document, path = service.get_document_file(db, profile_id, document_id, user)
    return FileResponse(
        path,
        media_type=document.content_type,
        filename=document.original_name,
        content_disposition_type="attachment",  # không cho trình duyệt hiển thị trực tiếp
        headers={"X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store"},
    )


@router.delete(
    "/{profile_id}/documents/{document_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Xoá minh chứng (draft / need_more_info)",
    responses={**_NOT_FOUND, **_NOT_EDITABLE},
)
def delete_document(
    profile_id: int,
    document_id: int,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    service.delete_document(db, profile_id, document_id, user, client_ip(request))
    return Response(status_code=status.HTTP_204_NO_CONTENT)
