"""Ngày giờ theo múi giờ Việt Nam (UTC+7, không có giờ mùa hè).

Dùng cho nghiệp vụ theo ngày như hạn chiến dịch: "quá end_date" tính theo ngày ở Việt Nam,
không theo giờ UTC của server. Test có thể monkeypatch `today_vn`.
"""

from datetime import date, datetime, timedelta, timezone

VN_TZ = timezone(timedelta(hours=7), name="Asia/Ho_Chi_Minh")


def now_vn() -> datetime:
    return datetime.now(VN_TZ)


def today_vn() -> date:
    return now_vn().date()
