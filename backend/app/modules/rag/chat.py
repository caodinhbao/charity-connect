"""E03 – Chatbot RAG (UC08).

    câu hỏi ─▶ chặn hỏi thông tin riêng tư (guard) ─▶ "refused", không tìm, không gọi LLM
            ─▶ tìm nguồn (E02) ─ không có nguồn đủ điểm ─▶ "no_info", KHÔNG gọi LLM (FR-CHAT-04)
            ─▶ LLM trả lời CHỈ từ nguồn, kèm số nguồn ─▶ "answered" + danh sách nguồn (FR-CHAT-03)

Server không lưu câu hỏi/câu trả lời (BR-R04): lịch sử do trình duyệt gửi kèm mỗi lần hỏi.
"""

import re
from dataclasses import dataclass, field
from enum import Enum

from sqlalchemy.orm import Session

from app.core.errors import ServiceUnavailableError
from app.modules.rag.embeddings import EmbeddingError
from app.modules.rag.guard import REFUSAL, is_private_request
from app.modules.rag.llm import Generator, LLMError, Turn, get_generator
from app.modules.rag.search import SearchHit, search

NO_INFO = (
    "Xin lỗi, hiện mình chưa có thông tin để trả lời câu hỏi này. "
    "Bạn có thể xem mục Câu hỏi thường gặp, trang các chiến dịch, hoặc liên hệ quản trị viên để được hỗ trợ."
)
TOP_K = 4


class ChatStatus(str, Enum):
    ANSWERED = "answered"
    NO_INFO = "no_info"
    REFUSED = "refused"


@dataclass
class ChatResult:
    status: ChatStatus
    answer: str
    sources: list[SearchHit] = field(default_factory=list)


def answer(db: Session, question: str, history: list[Turn],
           generator: Generator | None = None) -> ChatResult:
    question = question.strip()
    if is_private_request(question):
        return ChatResult(ChatStatus.REFUSED, REFUSAL)

    try:
        hits = search(db, question, k=TOP_K)
    except EmbeddingError as exc:
        raise ServiceUnavailableError(
            "Trợ lý tạm thời không tìm được dữ liệu, vui lòng thử lại", code="llm_unavailable"
        ) from exc
    if not hits:
        return ChatResult(ChatStatus.NO_INFO, NO_INFO)

    try:
        out = (generator or get_generator()).generate(question, hits, history)
    except LLMError as exc:
        raise ServiceUnavailableError(
            "Trợ lý đang bận hoặc phản hồi quá lâu, vui lòng thử lại", code="llm_unavailable"
        ) from exc

    if not out.found:
        return ChatResult(ChatStatus.NO_INFO, out.answer or NO_INFO)
    # Nguồn được trích; LLM không ghi số nào thì vẫn kèm các nguồn đã đưa cho nó
    if not out.cited:
        return ChatResult(ChatStatus.ANSWERED, out.answer, hits)
    return ChatResult(ChatStatus.ANSWERED, renumber(out.answer, out.cited), [hits[i - 1] for i in out.cited])


def renumber(text: str, cited: list[int]) -> str:
    """Đổi số trích dẫn theo thứ tự danh sách nguồn trả về: cited=[2, 4] → "[2]"→"[1]", "[4]"→"[2]".
    Số không nằm trong danh sách (LLM ghi sai) bị bỏ."""
    mapping = {old: new for new, old in enumerate(cited, 1)}

    def sub(m: re.Match) -> str:
        new = mapping.get(int(m.group(1)))
        return f"[{new}]" if new else ""

    return re.sub(r"\[(\d+)\]", sub, text)
