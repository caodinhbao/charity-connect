"""Giới hạn tần suất theo khoá (người dùng / IP / IP+email).

Dùng cho: số câu hỏi chatbot mỗi phút (BR-R05) và số lần đăng nhập sai (F03).

Lưu trong bộ nhớ tiến trình – đủ cho bản demo chạy 1 tiến trình. Chạy nhiều tiến trình /
nhiều máy thì cần chuyển sang Redis.
"""

import threading
import time
from collections import defaultdict, deque

_MAX_KEYS = 10_000


class RateLimiter:
    def __init__(self, limit: int, window_seconds: float = 60.0, clock=time.monotonic):
        self.limit = limit
        self.window = window_seconds
        self._clock = clock
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def _prune(self, key: str, now: float) -> deque[float]:
        q = self._hits[key]
        while q and now - q[0] >= self.window:
            q.popleft()
        return q

    def _wait(self, q: deque[float], now: float) -> float | None:
        return round(self.window - (now - q[0]), 1) if len(q) >= self.limit else None

    def _gc(self, now: float) -> None:
        # Dọn khoá đã hết hạn cho bộ nhớ không phình
        if len(self._hits) > _MAX_KEYS:
            for k in list(self._hits):
                if not self._prune(k, now):
                    del self._hits[k]

    def check(self, key: str) -> float | None:
        """Ghi nhận 1 lượt. Trả None nếu được phép, hoặc số giây phải chờ nếu vượt giới hạn."""
        now = self._clock()
        with self._lock:
            q = self._prune(key, now)
            wait = self._wait(q, now)
            if wait is None:
                q.append(now)
                self._gc(now)
            return wait

    def blocked(self, key: str) -> float | None:
        """Chỉ hỏi, không ghi nhận: số giây phải chờ nếu đã đủ `limit` lượt, ngược lại None."""
        now = self._clock()
        with self._lock:
            return self._wait(self._prune(key, now), now)

    def record(self, key: str) -> None:
        """Ghi nhận 1 lượt (vd. 1 lần đăng nhập sai)."""
        now = self._clock()
        with self._lock:
            self._prune(key, now).append(now)
            self._gc(now)

    def clear(self, key: str) -> None:
        with self._lock:
            self._hits.pop(key, None)

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()
