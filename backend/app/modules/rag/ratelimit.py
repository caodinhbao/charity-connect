"""Giữ đường import cũ – RateLimiter đã chuyển sang `app.core.ratelimit` (dùng chung với auth)."""

from app.core.ratelimit import RateLimiter

__all__ = ["RateLimiter"]
