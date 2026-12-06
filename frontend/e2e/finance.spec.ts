import { expect, test } from "@playwright/test";

import { ADMIN, API_URL, campaignIdByTitle, HOA_CAMPAIGN, loginViaApi, uid } from "./helpers";

/** Ngày hôm nay theo giờ Việt Nam (YYYY-MM-DD) */
function todayVN(): string {
  return new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
}

const vnd = (n: number) => `${n.toLocaleString("vi-VN")} đ`;

test("tài chính công khai: khoản chi mới hiện trong báo cáo, tổng khớp, tải được chứng từ (UC04, D05)", async ({ page, request }) => {
  const campaignId = await campaignIdByTitle(request, HOA_CAMPAIGN);
  const admin = await loginViaApi(request, ADMIN.email, ADMIN.password);
  const auth = { Authorization: `Bearer ${admin.access_token}` };
  const description = `Kiểm thử E2E ${uid()}`;

  // Admin ghi khoản chi kèm chứng từ công khai (giao diện Admin là task D06)
  const created = await request.post(`${API_URL}/api/v1/finance/expenses`, {
    headers: auth,
    multipart: {
      campaign_id: String(campaignId), amount: "10000", spent_on: todayVN(), description,
      payee: "Cửa hàng kiểm thử", receipt_public: "true",
      file: { name: "hoa-don.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 e2e") },
    },
  });
  expect(created.status(), await created.text()).toBe(201);
  const expenseId: number = (await created.json()).id;

  try {
    const summary = await (await request.get(`${API_URL}/api/v1/finance/summary`, {
      params: { campaign_id: campaignId },
    })).json();

    // Khách: từ trang chiến dịch sang báo cáo thu chi của chiến dịch đó
    await page.goto(`/campaigns/${campaignId}`);
    await page.getByRole("link", { name: "Xem thu chi công khai →" }).filter({ visible: true }).first().click();
    await expect(page).toHaveURL(new RegExp(`/finance\\?campaign=${campaignId}$`));
    await expect(page.getByRole("heading", { name: "Báo cáo tài chính công khai" })).toBeVisible();

    // Tổng thu = số "đã nhận" (chỉ giao dịch đã xác nhận); số liệu khớp API
    const stats = page.getByRole("region", { name: "Số liệu tổng" });
    await expect(stats.getByText(vnd(summary.total_income)).first()).toBeVisible();
    await expect(stats.getByText(vnd(summary.total_expense))).toBeVisible();
    await expect(stats.getByText(vnd(summary.balance))).toBeVisible();
    expect(summary.total_income).toBe(summary.campaign.raised_amount);

    // Khoản chi vừa ghi ở đầu danh sách, có mã đối soát + chứng từ tải được
    const row = page.getByRole("row").filter({ hasText: description });
    await expect(row.getByText(`−${vnd(10_000)}`)).toBeVisible();
    await expect(row.getByText(`CHI-${expenseId}`)).toBeVisible();
    const download = page.waitForEvent("download");
    await row.getByRole("link", { name: `Xem chứng từ CHI-${expenseId}` }).click();
    expect((await download).suggestedFilename()).toBe("hoa-don.pdf");

    // Lọc chỉ khoản thu → khoản chi biến mất
    await page.getByLabel("Loại").selectOption("income");
    await page.getByRole("button", { name: "Áp dụng bộ lọc" }).click();
    await expect(page).toHaveURL(/type=income/);
    await expect(page.getByRole("row").filter({ hasText: description })).toHaveCount(0);
  } finally {
    // Không sửa/xoá được khoản chi → huỷ kèm lý do để không ảnh hưởng số dư demo
    await request.post(`${API_URL}/api/v1/finance/expenses/${expenseId}/void`, {
      headers: auth, data: { reason: "Dọn dữ liệu kiểm thử E2E" },
    });
  }
});
