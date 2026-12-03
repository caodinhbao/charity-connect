"""Giới hạn số câu hỏi / phút cho mỗi người dùng hoặc IP (BR-R05, FR-CHAT-06).

Lưu trong bộ nhớ tiến trình – đủ cho bản demo chạy 1 tiến trình. Chạy nhiều tiến trình /
nhiều máy thì cần chuyển sang Redis.
"""

import threading
import time
from collections import defaultdict, deque


class RateLimiter:
    def __init__(self, limit: int, window_seconds: float = 60.0, clock=time.monotonic):
        self.limit = limit
        self.window = window_seconds
        self._clock = clock
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def check(self, key: str) -> float | None:
        """Ghi nhận 1 lượt. Trả None nếu được phép, hoặc số giây phải chờ nếu vượt giới hạn."""
        now = self._clock()
        with self._lock:
            q = self._hits[key]
            while q and now - q[0] >= self.window:
                q.popleft()
            if len(q) >= self.limit:
                return round(self.window - (now - q[0]), 1)
            q.append(now)
            # Dọn khoá rỗng cho bộ nhớ không phình
            if len(self._hits) > 10_000:
                for k in [k for k, v in self._hits.items() if not v]:
                    del self._hits[k]
            return None

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()
