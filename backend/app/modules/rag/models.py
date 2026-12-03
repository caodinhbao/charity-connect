"""Kho tri thức cho chatbot (E01). CHỈ chứa dữ liệu công khai (BR-R01, NFR-SEC-05):
FAQ/quy trình và chiến dịch đã công khai. Không bao giờ đưa hồ sơ hoàn cảnh vào đây.

- `rag_documents`: một nguồn (1 bài FAQ, 1 chiến dịch) – tiêu đề + link để trích dẫn.
- `rag_chunks`: các đoạn của nguồn + vector embedding (pgvector).
"""

import enum
from datetime import datetime

from pgvector.sqlalchemy import Vector
from sqlalchemy import (
    BigInteger,
    DateTime,
    Enum,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.db import Base

EMBEDDING_DIM = 768


class SourceType(str, enum.Enum):
    FAQ = "faq"  # FAQ / quy trình hỗ trợ (E05)
    CAMPAIGN = "campaign"  # chiến dịch đã công khai (published/closed)


class RagDocument(Base):
    __tablename__ = "rag_documents"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    source_type: Mapped[SourceType] = mapped_column(
        Enum(SourceType, name="rag_source_type", values_callable=lambda e: [m.value for m in e]),
        nullable=False,
    )
    # FAQ: tên file; chiến dịch: id
    source_id: Mapped[str] = mapped_column(String(100), nullable=False)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    url: Mapped[str] = mapped_column(String(255), nullable=False)
    # Băm nội dung + model embedding: không đổi thì bỏ qua khi lập chỉ mục lại
    content_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    embedding_model: Mapped[str] = mapped_column(String(100), nullable=False)
    indexed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    chunks: Mapped[list["RagChunk"]] = relationship(
        back_populates="document", cascade="all, delete-orphan", order_by="RagChunk.chunk_index"
    )

    __table_args__ = (UniqueConstraint("source_type", "source_id"),)


class RagChunk(Base):
    __tablename__ = "rag_chunks"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    document_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("rag_documents.id", ondelete="CASCADE"), nullable=False, index=True
    )
    chunk_index: Mapped[int] = mapped_column(Integer, nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    embedding = mapped_column(Vector(EMBEDDING_DIM), nullable=False)
    # Vector của các model khác nhau không so sánh được với nhau → lọc theo model khi tìm
    embedding_model: Mapped[str] = mapped_column(String(100), nullable=False)

    document: Mapped[RagDocument] = relationship(back_populates="chunks")

    __table_args__ = (
        UniqueConstraint("document_id", "chunk_index"),
        Index(
            "ix_rag_chunks_embedding_hnsw",
            "embedding",
            postgresql_using="hnsw",
            postgresql_ops={"embedding": "vector_cosine_ops"},
        ),
    )
