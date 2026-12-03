#!/bin/sh
set -e

# Tự cập nhật DB lên migration mới nhất trước khi chạy API.
# Tắt bằng RUN_MIGRATIONS=0 (ví dụ khi chạy nhiều bản backend cùng lúc).
if [ "${RUN_MIGRATIONS:-1}" = "1" ]; then
    echo "Running database migrations..."
    alembic upgrade head
fi

# Lập chỉ mục dữ liệu công khai cho chatbot (chỉ nguồn mới/đổi – chạy lại rẻ).
# Lỗi (vd. Gemini không gọi được) không chặn API. Tắt bằng RUN_RAG_INDEX=0.
if [ "${RUN_RAG_INDEX:-1}" = "1" ]; then
    echo "Indexing public data for chatbot..."
    python -m app.scripts.rag_index || echo "WARNING: rag_index failed, chatbot may lack data"
fi

exec "$@"
