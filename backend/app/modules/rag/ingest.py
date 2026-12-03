"""E01 – Lập chỉ mục: nguồn công khai → chia đoạn → embedding → lưu pgvector.

    python -m app.scripts.rag_index            # chỉ làm lại nguồn đã đổi
    python -m app.scripts.rag_index --full     # làm lại tất cả

Nguồn không đổi (cùng nội dung, cùng model embedding) được bỏ qua → chạy lại rẻ.
Nguồn không còn công khai (chiến dịch về nháp/xoá, mục FAQ bị xoá) bị gỡ khỏi chỉ mục.
"""

import hashlib
import logging
import re
from dataclasses import dataclass, field

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.audit.service import record_audit
from app.modules.rag.embeddings import Embedder, get_embedder
from app.modules.rag.models import RagChunk, RagDocument
from app.modules.rag.sources import Source, all_sources

logger = logging.getLogger(__name__)

CHUNK_CHARS = 900
OVERLAP_CHARS = 150


def chunk_text(text: str, size: int = CHUNK_CHARS, overlap: int = OVERLAP_CHARS) -> list[str]:
    """Chia theo đoạn văn, gộp tới ~`size` ký tự; đoạn quá dài cắt theo câu/khoảng trắng,
    các mảnh cắt nối tiếp có phần chồng `overlap` để không mất ngữ cảnh ở chỗ cắt."""
    text = re.sub(r"\r\n?", "\n", text).strip()
    if not text:
        return []
    paragraphs = [p.strip() for p in re.split(r"\n\s*\n", text) if p.strip()]

    pieces: list[str] = []
    for p in paragraphs:
        if len(p) <= size:
            pieces.append(p)
            continue
        start = 0
        while start < len(p):
            end = min(start + size, len(p))
            if end < len(p):
                cut = max(p.rfind(". ", start, end), p.rfind(" ", start, end))
                if cut > start + size // 2:
                    end = cut + 1
            pieces.append(p[start:end].strip())
            if end >= len(p):
                break
            start = max(end - overlap, start + 1)

    chunks: list[str] = []
    current = ""
    for piece in pieces:
        if current and len(current) + len(piece) + 2 > size:
            chunks.append(current)
            current = piece
        else:
            current = f"{current}\n\n{piece}" if current else piece
    if current:
        chunks.append(current)
    return chunks


def _hash(source: Source) -> str:
    return hashlib.sha256(f"{source.title}\n{source.url}\n{source.text}".encode()).hexdigest()


@dataclass
class IndexReport:
    embedding_model: str
    indexed: list[str] = field(default_factory=list)
    unchanged: int = 0
    removed: list[str] = field(default_factory=list)
    chunks: int = 0


def reindex(db: Session, *, full: bool = False, embedder: Embedder | None = None,
            actor_id: int | None = None) -> IndexReport:
    embedder = embedder or get_embedder()
    report = IndexReport(embedding_model=embedder.name)
    existing = {(d.source_type, d.source_id): d for d in db.scalars(select(RagDocument))}
    seen = set()

    for src in all_sources(db):
        key = (src.source_type, src.source_id)
        seen.add(key)
        digest = _hash(src)
        doc = existing.get(key)
        if (not full and doc and doc.content_hash == digest
                and doc.embedding_model == embedder.name):
            report.unchanged += 1
            continue

        # Tiêu đề đưa vào mỗi đoạn để đoạn giữa bài vẫn biết thuộc chủ đề nào
        parts = chunk_text(src.text)
        vectors = embedder.embed_documents([f"{src.title}\n{p}" for p in parts])

        if doc is None:
            doc = RagDocument(source_type=src.source_type, source_id=src.source_id)
            db.add(doc)
        doc.title, doc.url = src.title[:255], src.url
        doc.content_hash, doc.embedding_model = digest, embedder.name
        # Xoá đoạn cũ TRƯỚC khi chèn đoạn mới (tránh trùng (document_id, chunk_index))
        doc.chunks.clear()
        db.flush()
        doc.chunks = [
            RagChunk(chunk_index=i, content=p, embedding=v, embedding_model=embedder.name)
            for i, (p, v) in enumerate(zip(parts, vectors))
        ]
        report.indexed.append(f"{src.source_type.value}:{src.source_id}")
        report.chunks += len(parts)

    for key, doc in existing.items():
        if key not in seen:
            db.delete(doc)
            report.removed.append(f"{key[0].value}:{key[1]}")

    record_audit(
        db, actor_id=actor_id, action="rag.reindex", entity_type="rag_index", entity_id="all",
        after={"model": embedder.name, "indexed": len(report.indexed),
               "removed": len(report.removed), "full": full},
    )
    db.commit()
    logger.info("RAG reindex: %s mới/đổi, %s giữ nguyên, %s gỡ (model %s)",
                len(report.indexed), report.unchanged, len(report.removed), embedder.name)
    return report
