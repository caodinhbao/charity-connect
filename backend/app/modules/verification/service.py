"""Admin xác minh hồ sơ (UC03).

Chỉ hồ sơ `submitted` mới được quyết định:

    submitted ──approve──────▶ approved        (được tạo chiến dịch – C05)
              ──reject───────▶ rejected        (bắt buộc lý do, kết thúc)
              ──request_info─▶ need_more_info  (bắt buộc lý do; chủ hồ sơ sửa rồi gửi lại)

Trạng thái hồ sơ được đổi qua `profiles.service` (không truy cập bảng của module khác).
"""

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import ConflictError, NotFoundError
from app.core.pagination import Page, PageParams
from app.modules.audit.service import record_audit
from app.modules.auth.models import User
from app.modules.profiles import service as profiles
from app.modules.profiles.models import BeneficiaryProfile, ProfileStatus
from app.modules.profiles.schemas import ProfileOut
from app.modules.verification.models import DECISION_RESULT, Decision, VerificationDecision
from app.modules.verification.schemas import DecisionIn

AUDIT_ACTIONS = {
    Decision.APPROVE: "profile.approve",
    Decision.REJECT: "profile.reject",
    Decision.REQUEST_INFO: "profile.request_info",
}


def list_profiles(
    db: Session, params: PageParams, status: ProfileStatus | None, q: str | None
) -> Page:
    return profiles.list_for_review(db, params, status, q)


def _reviewable(profile: BeneficiaryProfile) -> BeneficiaryProfile:
    # Bản nháp chưa gửi thì Admin coi như không tồn tại
    if profile.status == ProfileStatus.DRAFT:
        raise NotFoundError(profiles.PROFILE_NOT_FOUND)
    return profile


def list_decisions(db: Session, profile_id: int) -> list[VerificationDecision]:
    return list(
        db.scalars(
            select(VerificationDecision)
            .where(VerificationDecision.profile_id == profile_id)
            .order_by(VerificationDecision.id)
        )
    )


def get_detail(db: Session, profile_id: int) -> dict:
    profile = _reviewable(profiles.get_profile(db, profile_id))
    return {
        **ProfileOut.model_validate(profile).model_dump(),
        "decisions": list_decisions(db, profile_id),
    }


def decide(
    db: Session, profile_id: int, admin: User, data: DecisionIn, ip: str | None
) -> VerificationDecision:
    profile = _reviewable(profiles.lock_profile(db, profile_id))

    if profile.status != ProfileStatus.SUBMITTED:
        # Admin khác đã xử lý, hoặc hồ sơ đang chờ người dùng bổ sung (UC03: yêu cầu tải lại)
        raise ConflictError(
            "Hồ sơ đã thay đổi trạng thái, vui lòng tải lại",
            code="profile_status_changed",
            details={"status": profile.status.value},
        )

    before = profile.status
    after = DECISION_RESULT[data.decision]
    profiles.set_review_result(profile, after, data.note)

    decision = VerificationDecision(
        profile_id=profile.id,
        admin_id=admin.id,
        decision=data.decision,
        from_status=before,
        to_status=after,
        note=data.note,
    )
    db.add(decision)
    db.flush()

    record_audit(
        db,
        actor_id=admin.id,
        action=AUDIT_ACTIONS[data.decision],
        entity_type=profiles.ENTITY,
        entity_id=profile.id,
        before={"status": before.value},
        after={"status": after.value, "note": data.note, "decision_id": decision.id},
        ip_address=ip,
    )
    db.commit()
    return decision
