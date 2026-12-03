"""API chatbot & tìm kiếm – prefix `/api/v1/rag`."""

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.db import get_db
from app.core.errors import ServiceUnavailableError, TooManyRequestsError
from app.modules.audit.service import client_ip
from app.modules.auth.dependencies import get_optional_user, require_admin
from app.modules.auth.models import User
from app.modules.rag import chat as chat_service
from app.modules.rag.embeddings import EmbeddingError
from app.modules.rag.ingest import reindex
from app.modules.rag.llm import Turn
from app.modules.rag.ratelimit import RateLimiter
from app.modules.rag.schemas import (
    MAX_QUESTION,
    ChatIn,
    ChatOut,
    FaqOut,
    ReindexOut,
    SearchHitOut,
    SourceOut,
)
from app.modules.rag.search import search as semantic_search
from app.modules.rag.sources import load_faq

router = APIRouter()

limiter = RateLimiter(get_settings().chat_rate_limit_per_minute)


def _rate_limit(request: Request, user: User | None) -> None:
    key = f"user:{user.id}" if user else f"ip:{client_ip(request) or 'unknown'}"
    wait = limiter.check(key)
    if wait is not None:
        raise TooManyRequestsError(
            f"Bạn hỏi hơi nhanh, vui lòng thử lại sau {int(wait) + 1} giây",
            code="rate_limited",
            details={"retry_after": wait},
        )


@router.post(
    "/chat",
    response_model=ChatOut,
    summary="Hỏi chatbot (khách cũng hỏi được). Trả lời kèm nguồn; server không lưu hội thoại",
    responses={
        429: {"description": "`rate_limited` – quá 10 câu/phút"},
        503: {"description": "`llm_unavailable` – LLM lỗi/quá thời gian, FE cho thử lại"},
    },
)
def chat(
    data: ChatIn,
    request: Request,
    user: User | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    _rate_limit(request, user)
    history = [Turn(t.role, t.content) for t in data.history]
    r = chat_service.answer(db, data.question, history)
    return ChatOut(
        status=r.status,
        answer=r.answer,
        sources=[SourceOut(title=h.title, url=h.url, source_type=h.source_type) for h in r.sources],
    )


@router.get(
    "/search",
    response_model=list[SearchHitOut],
    summary="Tìm kiếm ngữ nghĩa trên dữ liệu công khai (E02)",
)
def search(
    request: Request,
    q: str = Query(..., min_length=1, max_length=MAX_QUESTION),
    k: int = Query(5, ge=1, le=10),
    user: User | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    _rate_limit(request, user)
    try:
        hits = semantic_search(db, q.strip(), k=k)
    except EmbeddingError as exc:
        raise ServiceUnavailableError(code="llm_unavailable") from exc
    return [
        SearchHitOut(title=h.title, url=h.url, source_type=h.source_type,
                     snippet=h.content[:300], score=h.score)
        for h in hits
    ]


@router.get("/faq", response_model=list[FaqOut], summary="Câu hỏi thường gặp (nguồn của chatbot)")
def faq():
    return [FaqOut(slug=e.slug, title=e.title, body=e.body) for e in load_faq()]


@router.post(
    "/reindex",
    response_model=ReindexOut,
    summary="[Admin] Lập chỉ mục lại dữ liệu công khai (sau khi sửa FAQ / công khai chiến dịch)",
)
def reindex_now(
    full: bool = Query(False, description="true: làm lại tất cả"),
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    try:
        r = reindex(db, full=full, actor_id=admin.id)
    except EmbeddingError as exc:
        raise ServiceUnavailableError("Không gọi được dịch vụ embedding", code="llm_unavailable") from exc
    return ReindexOut(embedding_model=r.embedding_model, indexed=len(r.indexed),
                      unchanged=r.unchanged, removed=len(r.removed), chunks=r.chunks)
