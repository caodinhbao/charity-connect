"""Ghi audit log – các module khác chỉ gọi qua file này (FR-AUD-01, 02).

Cách dùng trong service của module khác, **cùng transaction** với thay đổi dữ liệu:

    from app.modules.audit.service import record_audit, client_ip

    before = {"status": campaign.status}
    campaign.status = "published"
    record_audit(
        db,
        actor_id=current_user.id,
        action="campaign.publish",
        entity_type="campaign",
        entity_id=campaign.id,
        before=before,
        after={"status": campaign.status},
        ip_address=client_ip(request),
    )
    db.commit()   # thay đổi và log cùng lưu, hoặc cùng huỷ

Quy ước `action`: `<entity>.<động từ>`, ví dụ `campaign.create`, `campaign.publish`,
`donation.confirm`, `in_kind.receive`, `profile.approve`.
"""

from typing import Any

from fastapi import Request
from fastapi.encoders import jsonable_encoder
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.modules.audit.models import AuditLog

# Không bao giờ ghi các trường này vào log, kể cả khi lỡ truyền vào
SENSITIVE_KEYS = frozenset({"password", "password_hash", "token", "access_token", "secret"})
REDACTED = "***"


def _sanitize(data: dict[str, Any] | None) -> dict[str, Any] | None:
    if data is None:
        return None
    encoded = jsonable_encoder(data)  # datetime, Decimal, Enum, UUID → JSON

    def scrub(value: Any) -> Any:
        if isinstance(value, dict):
            return {
                k: REDACTED if k.lower() in SENSITIVE_KEYS else scrub(v)
                for k, v in value.items()
            }
        if isinstance(value, list):
            return [scrub(v) for v in value]
        return value

    return scrub(encoded)


def record_audit(
    db: Session,
    *,
    actor_id: int | None,
    action: str,
    entity_type: str,
    entity_id: int | str,
    before: dict[str, Any] | None = None,
    after: dict[str, Any] | None = None,
    ip_address: str | None = None,
) -> AuditLog:
    """Thêm một bản ghi audit vào session hiện tại. **Không commit** – người gọi commit.

    `actor_id=None` nghĩa là hệ thống tự thực hiện (callback thanh toán, tự đóng chiến dịch).
    """
    log = AuditLog(
        actor_id=actor_id,
        action=action,
        entity_type=entity_type,
        entity_id=str(entity_id),
        before=_sanitize(before),
        after=_sanitize(after),
        ip_address=ip_address,
    )
    db.add(log)
    db.flush()  # lấy id ngay, và báo lỗi sớm nếu actor_id không tồn tại
    return log


def client_ip(request: Request) -> str | None:
    """IP người gọi (ghi audit log, giới hạn số lượt hỏi chatbot).

    `X-Forwarded-For` do người dùng tự gửi được → chỉ tin khi chạy sau reverse proxy đã khai báo
    (`TRUSTED_PROXY_HOPS` = số proxy phía trước, vd. Render = 1). Mỗi proxy THÊM IP nó thấy vào
    cuối header, nên lấy phần tử thứ N tính từ bên phải; phần bên trái có thể bị giả.
    """
    hops = get_settings().trusted_proxy_hops
    forwarded = request.headers.get("x-forwarded-for")
    if hops > 0 and forwarded:
        chain = [ip.strip() for ip in forwarded.split(",") if ip.strip()]
        if chain:
            return chain[-min(hops, len(chain))][:45]
    return request.client.host if request.client else None


def list_entity_history(db: Session, entity_type: str, entity_id: int | str) -> list[AuditLog]:
    """Lịch sử thay đổi của một đối tượng, cũ → mới (dùng cho test và đối soát)."""
    stmt = (
        select(AuditLog)
        .where(AuditLog.entity_type == entity_type, AuditLog.entity_id == str(entity_id))
        .order_by(AuditLog.created_at, AuditLog.id)
    )
    return list(db.scalars(stmt))
