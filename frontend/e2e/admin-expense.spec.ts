import { expect, test } from "@playwright/test";

import { ADMIN, API_URL, campaignIdByTitle, HOA_CAMPAIGN, loginViaApi, signIn, uid } from "./helpers";

function todayVN(): string {
  return new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
}

test("Admin: ghi khoản chi kèm chứng từ → công khai chứng từ → hiện trên báo cáo → huỷ có lý do (D06)", async ({ page, request }) => {
  const campaignId = await campaignIdByTitle(request, HOA_CAMPAIGN);
  const admin = await loginViaApi(request, ADMIN.email, ADMIN.password);
  const auth = { Authorization: `Bearer ${admin.access_token}` };
  const description = `Chi E2E ${uid()}`;
  let expenseId: string | undefined;

  try {
    await signIn(page, admin);
    await page.goto("/admin");
    await page.getByRole("link", { name: "Khoản chi" }).click();
    await expect(page).toHaveURL(/\/admin\/expenses$/);

    // 1. Ghi nhận (chứng từ mặc định không công khai) – có bước xác nhận
    await page.getByRole("button", { name: "+ Ghi nhận khoản chi" }).click();
    const form = page.getByRole("form", { name: "Ghi nhận khoản chi" });
    await form.getByLabel(/Chiến dịch/).selectOption(String(campaignId));
    await expect(form.getByText(/Số dư hiện tại:/)).toBeVisible();
    await form.getByLabel(/Số tiền/).fill("10.000");
    await form.getByLabel(/Ngày chi/).fill(todayVN());
    await form.getByLabel(/Nội dung chi/).fill(description);
    await form.getByLabel(/Đơn vị nhận tiền/).fill("Cửa hàng kiểm thử");
    await form.getByLabel(/Chứng từ/).setInputFiles({
      name: "hoa-don.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 e2e"),
    });
    await form.getByRole("button", { name: "Ghi nhận" }).click();
    await expect(form.getByText(/không sửa, không xoá được/)).toBeVisible();
    await form.getByRole("button", { name: "Xác nhận ghi nhận" }).click();

    const toast = page.getByText(/Đã ghi nhận khoản chi CHI-\d+/);
    await expect(toast).toBeVisible();
    expenseId = (await toast.textContent())!.match(/CHI-(\d+)/)![1];
    const card = page.getByRole("listitem").filter({ hasText: description });
    await expect(card.getByText("Chứng từ ẩn")).toBeVisible();

    // 2. Báo cáo công khai: có khoản chi nhưng chứng từ "Không công khai"
    const report = await page.context().browser()!.newPage();
    await report.goto(`/finance?campaign=${campaignId}`);
    const row = report.getByRole("row").filter({ hasText: description });
    await expect(row.getByText("Không công khai")).toBeVisible();

    // 3. Admin công khai chứng từ → khách tải được
    await card.getByRole("button", { name: "Công khai chứng từ" }).click();
    await expect(card.getByText("Chứng từ công khai")).toBeVisible();
    await report.reload();
    await expect(row.getByRole("link", { name: `Xem chứng từ CHI-${expenseId}` })).toBeVisible();

    // 4. Huỷ (bắt buộc lý do) → biến mất khỏi báo cáo công khai, Admin vẫn thấy
    await card.getByRole("button", { name: "Huỷ khoản chi…" }).click();
    await card.getByLabel(/Lý do huỷ/).fill("Kiểm thử E2E");
    await card.getByRole("button", { name: "Xác nhận huỷ" }).click();
    await expect(card.getByText(/Lý do: Kiểm thử E2E/)).toBeVisible();
    await expect(card.getByText("Đã huỷ")).toBeVisible();
    await report.reload();
    await expect(report.getByRole("heading", { name: "Danh sách thu chi công khai" })).toBeVisible();
    await expect(report.getByRole("row").filter({ hasText: description })).toHaveCount(0);
    await report.close();
  } finally {
    // Lỗi giữa chừng: vẫn huỷ để không ảnh hưởng số dư demo (409 nếu đã huỷ – bỏ qua)
    if (expenseId) {
      await request.post(`${API_URL}/api/v1/finance/expenses/${expenseId}/void`, {
        headers: auth, data: { reason: "Dọn dữ liệu kiểm thử E2E" },
      });
    }
  }
});
