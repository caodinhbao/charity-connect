#!/bin/sh
set -e

# Tự cập nhật DB lên migration mới nhất trước khi chạy API.
# Tắt bằng RUN_MIGRATIONS=0 (ví dụ khi chạy nhiều bản backend cùng lúc).
if [ "${RUN_MIGRATIONS:-1}" = "1" ]; then
    echo "Running database migrations..."
    alembic upgrade head
fi

exec "$@"
