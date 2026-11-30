"""Nghiệp vụ hồ sơ hoàn cảnh (UC02).

Quy tắc quyền (scope-mvp mục 5 – Hồ sơ):
- Chỉ **chủ hồ sơ** được tạo, sửa, gửi, thêm/xoá minh chứng.
- Chủ hồ sơ và **Admin** được xem hồ sơ và tải minh chứng.
- Người khác truy cập → 404 (không tiết lộ hồ sơ có tồn tại hay không).

Chuyển trạng thái trong module này: draft / need_more_info → submitted.
Các bước duyệt (submitted → approved / rejected / need_more_info) thuộc C03 – verification.

Module khác dùng: `get_profile`, `get_approved_profile`, `list_approved` (C05 tạo chiến dịch);
`list_for_review`, `lock_profile`, `set_review_result` (C03 xác minh).
"""

from datetime import datetime, timezone

from fastapi import UploadFile
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import BadRequestError, ConflictError, ForbiddenError, NotFoundError
from app.core.pagination import Page, PageParams, paginate
from app.core.uploads import delete_file, file_path, read_upload, save_file
from app.modules.audit.service import record_audit
from app.modules.auth.models import User, UserRole
from app.modules.profiles.models import (
    EDITABLE_STATUSES,
    BeneficiaryProfile,
    ProfileDocument,
    ProfileStatus,
)
from app.modules.profiles.schemas import REQUIRED_ON_SUBMIT, ProfileIn

ENTITY = "profile"
UPLOAD_SUBDIR = "profiles"
MAX_DOCUMENTS = 10

PROFILE_NOT_FOUND = "Không tìm thấy hồ sơ"


# --- Dùng cho module khác -----------------------------------------------------


def get_profile(db: Session, profile_id: int) -> BeneficiaryProfile:
    profile = db.get(BeneficiaryProfile, profile_id)
    if profile is None:
        raise NotFoundError(PROFILE_NOT_FOUND)
    return profile


def get_approved_profile(db: Session, profile_id: int) -> BeneficiaryProfile:
    """Hồ sơ đã duyệt – điều kiện để tạo chiến dịch (BR-C01)."""
    profile = get_profile(db, profile_id)
    if profile.status != ProfileStatus.APPROVED:
        raise ConflictError(
            "Chỉ tạo chiến dịch từ hồ sơ đã được duyệt",
            code="profile_not_approved",
            details={"status": profile.status.value},
        )
    return profile


def list_approved(db: Session, exclude_ids: set[int] = frozenset()) -> list[BeneficiaryProfile]:
    """Hồ sơ đã duyệt (C05: chọn hồ sơ để tạo chiến dịch), mới duyệt trước."""
    stmt = select(BeneficiaryProfile).where(BeneficiaryProfile.status == ProfileStatus.APPROVED)
    if exclude_ids:
        stmt = stmt.where(BeneficiaryProfile.id.not_in(exclude_ids))
    return list(db.scalars(stmt.order_by(BeneficiaryProfile.updated_at.desc())))


# Hàm cho module verification (C03): chỉ Admin gọi, router bên đó đã kiểm tra quyền.

REVIEWABLE_STATUSES = (
    ProfileStatus.SUBMITTED,
    ProfileStatus.NEED_MORE_INFO,
    ProfileStatus.APPROVED,
    ProfileStatus.REJECTED,
)


def list_for_review(
    db: Session, params: PageParams, status: ProfileStatus | None, q: str | None
) -> Page:
    """Danh sách hồ sơ cho Admin. Bản nháp (chưa gửi) không bao giờ hiện ra."""
    stmt = select(BeneficiaryProfile).where(
        BeneficiaryProfile.status.in_([status] if status else REVIEWABLE_STATUSES)
    )
    if q and (q := q.strip()):
        cond = BeneficiaryProfile.full_name.ilike(f"%{q}%")
        if q.isdigit():
            cond = cond | (BeneficiaryProfile.id == int(q))
        stmt = stmt.where(cond)
    # Hồ sơ gửi sớm nhất xử lý trước
    stmt = stmt.order_by(
        BeneficiaryProfile.submitted_at.asc().nulls_last(), BeneficiaryProfile.id.asc()
    )
    return paginate(db, stmt, params)


def lock_profile(db: Session, profile_id: int) -> BeneficiaryProfile:
    """Lấy hồ sơ và khoá dòng (SELECT … FOR UPDATE) để đổi trạng thái an toàn."""
    profile = db.scalars(
        select(BeneficiaryProfile)
        .where(BeneficiaryProfile.id == profile_id)
        .with_for_update()
    ).one_or_none()
    if profile is None:
        raise NotFoundError(PROFILE_NOT_FOUND)
    return profile


def set_review_result(
    profile: BeneficiaryProfile, status: ProfileStatus, note: str | None
) -> None:
    """Ghi kết quả xác minh. Không commit – module gọi tự ghi audit rồi commit."""
    profile.status = status
    profile.review_note = note


# --- Kiểm tra quyền -----------------------------------------------------------


def _is_admin(user: User) -> bool:
    return user.role == UserRole.ADMIN


def get_for_view(db: Session, profile_id: int, user: User) -> BeneficiaryProfile:
    """Chủ hồ sơ hoặc Admin."""
    profile = db.get(BeneficiaryProfile, profile_id)
    if profile is None or (profile.owner_id != user.id and not _is_admin(user)):
        raise NotFoundError(PROFILE_NOT_FOUND)
    return profile


def _get_for_edit(db: Session, profile_id: int, user: User) -> BeneficiaryProfile:
    """Chỉ chủ hồ sơ, hồ sơ đang ở trạng thái được sửa. Khoá dòng để tránh sửa/gửi đồng thời."""
    profile = lock_profile(db, profile_id)
    if profile.owner_id != user.id:
        if _is_admin(user):
            raise ForbiddenError("Admin không sửa nội dung hồ sơ của người dùng")
        raise NotFoundError(PROFILE_NOT_FOUND)
    if profile.status not in EDITABLE_STATUSES:
        raise ConflictError(
            "Hồ sơ đã gửi, không thể chỉnh sửa",
            code="profile_not_editable",
            details={"status": profile.status.value},
        )
    return profile


# --- Hồ sơ --------------------------------------------------------------------


def _changed_fields(profile: BeneficiaryProfile, data: ProfileIn) -> list[str]:
    changed = []
    for field, value in data.model_dump(exclude_unset=True).items():
        if getattr(profile, field) != value:
            setattr(profile, field, value)
            changed.append(field)
    return changed


def _audit(db, user: User, profile: BeneficiaryProfile, action: str, ip: str | None, **kw):
    # Chỉ ghi tên trường / trạng thái – không ghi nội dung riêng tư vào audit log
    record_audit(
        db,
        actor_id=user.id,
        action=action,
        entity_type=ENTITY,
        entity_id=profile.id,
        ip_address=ip,
        **kw,
    )


def create_profile(db: Session, user: User, data: ProfileIn, ip: str | None) -> BeneficiaryProfile:
    profile = BeneficiaryProfile(owner_id=user.id, status=ProfileStatus.DRAFT)
    db.add(profile)
    fields = _changed_fields(profile, data)
    db.flush()
    _audit(db, user, profile, "profile.create", ip, after={"status": "draft", "fields": fields})
    db.commit()
    return profile


def list_my_profiles(db: Session, user: User, params: PageParams) -> Page:
    stmt = (
        select(BeneficiaryProfile)
        .where(BeneficiaryProfile.owner_id == user.id)
        .order_by(BeneficiaryProfile.id.desc())
    )
    return paginate(db, stmt, params)


def update_profile(
    db: Session, profile_id: int, user: User, data: ProfileIn, ip: str | None
) -> BeneficiaryProfile:
    profile = _get_for_edit(db, profile_id, user)
    fields = _changed_fields(profile, data)
    if fields:
        _audit(db, user, profile, "profile.update", ip, after={"fields": fields})
    db.commit()
    return profile


def _missing_for_submit(profile: BeneficiaryProfile) -> list[str]:
    missing = [f for f in REQUIRED_ON_SUBMIT if not getattr(profile, f)]
    if not profile.documents:
        missing.append("documents")
    return missing


def submit_profile(db: Session, profile_id: int, user: User, ip: str | None) -> BeneficiaryProfile:
    profile = _get_for_edit(db, profile_id, user)

    missing = _missing_for_submit(profile)
    if missing:
        raise BadRequestError(
            "Hồ sơ chưa đủ thông tin bắt buộc hoặc chưa có minh chứng",
            code="profile_incomplete",
            details={"missing": missing},
        )

    before = profile.status.value
    profile.status = ProfileStatus.SUBMITTED
    profile.submitted_at = datetime.now(timezone.utc)
    profile.review_note = None  # lý do của vòng trước đã được xử lý
    _audit(
        db, user, profile, "profile.submit", ip,
        before={"status": before}, after={"status": profile.status.value},
    )
    db.commit()
    return profile


# --- Minh chứng ---------------------------------------------------------------


def add_document(
    db: Session, profile_id: int, user: User, file: UploadFile, ip: str | None
) -> ProfileDocument:
    profile = _get_for_edit(db, profile_id, user)
    if len(profile.documents) >= MAX_DOCUMENTS:
        raise ConflictError(
            f"Mỗi hồ sơ tối đa {MAX_DOCUMENTS} file minh chứng",
            code="too_many_documents",
            details={"max": MAX_DOCUMENTS},
        )

    upload = read_upload(file)
    stored_name = save_file(UPLOAD_SUBDIR, upload)
    try:
        document = ProfileDocument(
            original_name=upload.original_name,
            stored_name=stored_name,
            content_type=upload.content_type,
            size_bytes=upload.size,
        )
        profile.documents.append(document)
        db.flush()
        _audit(
            db, user, profile, "profile.add_document", ip,
            after={"document_id": document.id, "content_type": upload.content_type,
                   "size_bytes": upload.size},
        )
        db.commit()
    except Exception:
        db.rollback()
        delete_file(stored_name)  # không để lại file mồ côi khi DB lỗi
        raise
    return document


def _find_document(profile: BeneficiaryProfile, document_id: int) -> ProfileDocument:
    for document in profile.documents:
        if document.id == document_id:
            return document
    raise NotFoundError("Không tìm thấy file minh chứng")


def get_document_file(db: Session, profile_id: int, document_id: int, user: User):
    """Trả (document, đường dẫn file) nếu người xem có quyền."""
    document = _find_document(get_for_view(db, profile_id, user), document_id)
    path = file_path(document.stored_name)
    if not path.is_file():
        raise NotFoundError("File minh chứng không còn trên máy chủ", code="file_missing")
    return document, path


def delete_document(
    db: Session, profile_id: int, document_id: int, user: User, ip: str | None
) -> None:
    profile = _get_for_edit(db, profile_id, user)
    document = _find_document(profile, document_id)
    stored_name = document.stored_name
    profile.documents.remove(document)
    _audit(db, user, profile, "profile.delete_document", ip, before={"document_id": document_id})
    db.commit()
    delete_file(stored_name)  # xoá file sau khi DB đã commit
