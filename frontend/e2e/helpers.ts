import { expect, type APIRequestContext, type Page } from "@playwright/test";

export const API_URL = process.env.E2E_API_URL ?? "http://localhost:8000";
export const ADMIN = { email: "admin.demo@example.com", password: "Demo12345" };
/** Chiến dịch có sẵn từ seed: đang nhận quyên góp, có hiện vật */
export const HOA_CAMPAIGN = "Viện phí chạy thận cho chị Hoa";

export function uid(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

interface TokenResponse {
  access_token: string;
  expires_in: number;
  user: { id: number; full_name: string };
}

/** Tạo tài khoản mới qua API (nhanh hơn đi qua form) */
export async function registerViaApi(request: APIRequestContext, name = "Nhà hảo tâm E2E") {
  const email = `e2e.${uid()}@example.com`;
  const res = await request.post(`${API_URL}/api/v1/auth/register`, {
    data: { email, password: "matkhau123", full_name: name },
  });
  expect(res.ok()).toBeTruthy();
  return { email, password: "matkhau123", name, token: (await res.json()) as TokenResponse };
}

export async function loginViaApi(request: APIRequestContext, email: string, password: string) {
  const res = await request.post(`${API_URL}/api/v1/auth/login`, { data: { email, password } });
  expect(res.ok()).toBeTruthy();
  return (await res.json()) as TokenResponse;
}

/** Đặt token vào trình duyệt như khi đăng nhập qua form (tokenStore, key "cc.auth") */
export async function signIn(page: Page, token: TokenResponse) {
  await page.goto("/");
  await page.evaluate(
    ({ token, expiresIn }) =>
      localStorage.setItem("cc.auth", JSON.stringify({ token, expiresAt: Date.now() + expiresIn * 1000 })),
    { token: token.access_token, expiresIn: token.expires_in },
  );
  await page.reload();
}

export async function campaignIdByTitle(request: APIRequestContext, title: string): Promise<number> {
  const res = await request.get(`${API_URL}/api/v1/campaigns`, { params: { q: title, page_size: 5 } });
  const body = await res.json();
  const found = body.items.find((c: { title: string }) => c.title === title);
  expect(found, `Không thấy chiến dịch "${title}" – đã seed chưa?`).toBeTruthy();
  return found.id;
}

export async function raisedAmount(request: APIRequestContext, campaignId: number): Promise<number> {
  const res = await request.get(`${API_URL}/api/v1/campaigns/${campaignId}`);
  return (await res.json()).raised_amount;
}

/** PNG 1×1 hợp lệ làm minh chứng */
export const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);
