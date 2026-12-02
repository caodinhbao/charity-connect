"""Ký / kiểm tra chữ ký callback thanh toán bằng HMAC-SHA256 (NFR-SEC-04).

Chữ ký tính trên **đúng chuỗi byte của body** (không parse rồi dump lại) và gửi trong
header `X-Signature` dạng hex. So sánh bằng `hmac.compare_digest` để tránh timing attack.
"""

import hashlib
import hmac
import json
from typing import Any

from app.core.config import get_settings

SIGNATURE_HEADER = "X-Signature"


def sign(body: bytes, secret: str | None = None) -> str:
    key = (secret or get_settings().payment_webhook_secret).encode()
    return hmac.new(key, body, hashlib.sha256).hexdigest()


def verify(body: bytes, signature: str | None) -> bool:
    if not signature:
        return False
    return hmac.compare_digest(sign(body), signature.strip().lower())


def encode_payload(payload: dict[str, Any]) -> bytes:
    """Dạng body chuẩn sandbox dùng khi gửi callback."""
    return json.dumps(payload, separators=(",", ":"), sort_keys=True).encode()
