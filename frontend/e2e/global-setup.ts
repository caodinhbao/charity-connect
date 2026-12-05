/** Kiểm tra backend đang chạy và đã có dữ liệu demo trước khi chạy E2E. */

import { ADMIN, API_URL } from "./helpers";

export default async function globalSetup() {
  const health = await fetch(`${API_URL}/health`).catch(() => null);
  if (!health?.ok) {
    throw new Error(`Backend không chạy ở ${API_URL}. Chạy: docker compose up -d db backend`);
  }
  const login = await fetch(`${API_URL}/api/v1/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(ADMIN),
  });
  if (!login.ok) {
    throw new Error(
      "Chưa có dữ liệu demo (admin.demo@example.com). Chạy: docker compose exec backend python -m app.scripts.seed",
    );
  }
}
