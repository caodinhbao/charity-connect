from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints

from app.modules.rag.chat import ChatStatus
from app.modules.rag.models import SourceType

MAX_QUESTION = 500  # FR-CHAT-06


class HistoryTurn(BaseModel):
    role: Literal["user", "assistant"]
    content: Annotated[str, StringConstraints(max_length=4000)]


class ChatIn(BaseModel):
    question: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=MAX_QUESTION)]
    # Lịch sử lưu ở trình duyệt (BR-R04); server chỉ dùng vài lượt gần nhất làm ngữ cảnh
    history: list[HistoryTurn] = Field(default_factory=list, max_length=20)


class SourceOut(BaseModel):
    title: str
    url: str = Field(description="Đường dẫn trang FE: /faq#…, /campaigns/<id>")
    source_type: SourceType


class ChatOut(BaseModel):
    status: ChatStatus = Field(description="answered | no_info (không có nguồn) | refused (hỏi thông tin riêng tư)")
    answer: str
    sources: list[SourceOut]


class SearchHitOut(SourceOut):
    snippet: str
    score: float


class FaqOut(BaseModel):
    slug: str
    title: str
    body: str


class ReindexOut(BaseModel):
    embedding_model: str
    indexed: int
    unchanged: int
    removed: int
    chunks: int
