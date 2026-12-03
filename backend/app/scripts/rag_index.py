"""Lập chỉ mục dữ liệu công khai cho chatbot (E01).

    python -m app.scripts.rag_index          # chỉ nguồn mới/đổi
    python -m app.scripts.rag_index --full   # làm lại tất cả (sau khi đổi EMBEDDING_MODEL / LLM_API_KEY)

Trong Docker:

    docker compose exec backend python -m app.scripts.rag_index
"""

import argparse
import sys

from app.core.db import SessionLocal
from app.modules.rag.embeddings import EmbeddingError
from app.modules.rag.ingest import reindex


def main() -> int:
    parser = argparse.ArgumentParser(description="Lập chỉ mục dữ liệu công khai cho chatbot")
    parser.add_argument("--full", action="store_true", help="Làm lại toàn bộ")
    args = parser.parse_args()

    with SessionLocal() as db:
        try:
            r = reindex(db, full=args.full)
        except EmbeddingError as exc:
            print(f"Lỗi gọi dịch vụ embedding: {exc}", file=sys.stderr)
            return 1
    print(f"Model embedding: {r.embedding_model}")
    print(f"Lập chỉ mục: {len(r.indexed)} nguồn ({r.chunks} đoạn); giữ nguyên: {r.unchanged}; gỡ: {len(r.removed)}")
    for name in r.indexed:
        print(f"  + {name}")
    for name in r.removed:
        print(f"  - {name}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
