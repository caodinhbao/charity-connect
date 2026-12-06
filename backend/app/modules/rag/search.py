"""E02 – Tìm kiếm ngữ nghĩa trên kho tri thức công khai, có lọc quyền.

`search(db, query)` → các nguồn liên quan nhất (mỗi nguồn 1 đoạn tốt nhất), điểm cosine 0–1.

Lọc quyền (BR-R01, BR-R03):
- Kho chỉ chứa dữ liệu công khai (xem sources.py).
- Kiểm tra lại lúc tìm: nguồn chiến dịch phải VẪN đang công khai (vừa bị ẩn → bỏ, dù chưa lập chỉ mục lại).
- Chỉ so với vector cùng model embedding đang dùng.
"""

from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.campaigns import service as campaigns
from app.modules.finance import service as finance
from app.modules.rag.embeddings import Embedder, get_embedder, min_score
from app.modules.rag.models import RagChunk, RagDocument, SourceType

MAX_K = 10


@dataclass(frozen=True)
class SearchHit:
    source_type: SourceType
    source_id: str
    title: str
    url: str
    content: str
    score: float
    #: Số liệu hiện tại (chỉ chiến dịch): đã nhận, trạng thái, thu chi… lấy trực tiếp từ DB
    live_facts: str | None = None


def search(
    db: Session,
    query: str,
    *,
    k: int = 5,
    threshold: float | None = None,
    embedder: Embedder | None = None,
) -> list[SearchHit]:
    embedder = embedder or get_embedder()
    threshold = min_score(embedder) if threshold is None else threshold
    k = max(1, min(k, MAX_K))
    qvec = embedder.embed_query(query)

    distance = RagChunk.embedding.cosine_distance(qvec)
    rows = db.execute(
        select(RagChunk, RagDocument, (1 - distance).label("score"))
        .join(RagDocument, RagDocument.id == RagChunk.document_id)
        .where(RagChunk.embedding_model == embedder.name)
        .order_by(distance)
        .limit(k * 4)  # lấy dư rồi gộp theo nguồn
    ).all()

    best: dict[int, tuple[RagChunk, RagDocument, float]] = {}
    for chunk, doc, score in rows:
        if score < threshold:
            continue
        if doc.id not in best or score > best[doc.id][2]:
            best[doc.id] = (chunk, doc, float(score))

    campaign_ids = {int(d.source_id) for _, d, _ in best.values() if d.source_type == SourceType.CAMPAIGN}
    facts = campaigns.live_facts(db, campaign_ids)  # chỉ chiến dịch còn công khai
    money = finance.public_facts(db, set(facts))  # báo cáo thu chi công khai (BR-R01)

    hits = []
    for chunk, doc, score in sorted(best.values(), key=lambda t: t[2], reverse=True):
        live = None
        if doc.source_type == SourceType.CAMPAIGN:
            live = facts.get(int(doc.source_id))
            if live is None:
                continue  # không còn công khai
            if money.get(int(doc.source_id)):
                live = f"{live}; {money[int(doc.source_id)]}"
        hits.append(SearchHit(doc.source_type, doc.source_id, doc.title, doc.url,
                              chunk.content, round(score, 4), live))
        if len(hits) == k:
            break
    return hits
