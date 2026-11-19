"""Phân trang dùng chung (FR-AUD-05).

Dùng trong router:

    @router.get("", response_model=Page[CampaignOut])
    def list_campaigns(params: PageParams = Depends(), db: Session = Depends(get_db)):
        stmt = select(Campaign).where(...).order_by(Campaign.created_at.desc())
        return paginate(db, stmt, params)

Response:

    {"items": [...], "total": 42, "page": 1, "page_size": 20, "total_pages": 3}
"""

from dataclasses import dataclass
from math import ceil
from typing import Any, Generic, TypeVar

from fastapi import Query
from pydantic import BaseModel
from sqlalchemy import Select, func, select
from sqlalchemy.orm import Session

DEFAULT_PAGE_SIZE = 20
MAX_PAGE_SIZE = 100

T = TypeVar("T")


@dataclass
class PageParams:
    """Dependency đọc `?page=&page_size=` và kiểm tra giới hạn (sai → 422)."""

    page: int = Query(1, ge=1, description="Trang, bắt đầu từ 1")
    page_size: int = Query(
        DEFAULT_PAGE_SIZE, ge=1, le=MAX_PAGE_SIZE, description="Số bản ghi mỗi trang"
    )

    @property
    def offset(self) -> int:
        return (self.page - 1) * self.page_size

    @property
    def limit(self) -> int:
        return self.page_size


class Page(BaseModel, Generic[T]):
    items: list[T]
    total: int
    page: int
    page_size: int
    total_pages: int


def paginate(db: Session, stmt: Select[Any], params: PageParams) -> Page[Any]:
    """Đếm tổng và lấy đúng một trang từ câu `select(...)`.

    - `stmt` chọn một entity (`select(Campaign)`) → `items` là list model.
    - `stmt` chọn nhiều cột → `items` là list Row.
    Luôn có `order_by` trong `stmt` để thứ tự giữa các trang ổn định.
    """
    count_stmt = select(func.count()).select_from(stmt.order_by(None).subquery())
    total = db.execute(count_stmt).scalar_one()

    result = db.execute(stmt.offset(params.offset).limit(params.limit))
    single_entity = len(stmt.column_descriptions) == 1
    items = list(result.scalars().all() if single_entity else result.all())

    return Page(
        items=items,
        total=total,
        page=params.page,
        page_size=params.page_size,
        total_pages=ceil(total / params.page_size) if total else 0,
    )
