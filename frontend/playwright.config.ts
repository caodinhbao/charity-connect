/**
 * E2E (F02) – luồng TV2: chiến dịch → quyên góp tiền/hiện vật → Admin xử lý → chatbot.
 *
 * Cần backend đang chạy (mặc định http://localhost:8000) và ĐÃ seed dữ liệu demo:
 *     docker compose up -d db backend
 *     docker compose exec backend python -m app.scripts.seed
 * rồi:
 *     npm run e2e          # build bản production + chạy test (Chromium)
 *
 * Test tự tạo tài khoản/chiến dịch riêng mỗi lần chạy (tên có mã ngẫu nhiên) → chạy lại được,
 * nhưng có thêm dữ liệu test trong DB: đừng chạy trên DB dùng để demo.
 */

import { defineConfig, devices } from "@playwright/test";

const API_URL = process.env.E2E_API_URL ?? "http://localhost:8000";
const PORT = Number(process.env.E2E_PORT ?? 3000);

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false, // dùng chung dữ liệu seed + giới hạn lượt chatbot theo IP
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  globalSetup: "./e2e/global-setup.ts",
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: "vi-VN",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    // Bản production (đã build với NEXT_PUBLIC_API_URL = API_URL)
    command: `npm run start -- -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
  metadata: { apiUrl: API_URL },
});
