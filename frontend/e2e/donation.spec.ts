import { expect, test } from "@playwright/test";

import { campaignIdByTitle, HOA_CAMPAIGN, raisedAmount, registerViaApi, signIn, uid } from "./helpers";

test.describe("Quyên góp tiền qua sandbox", () => {
  test("đăng ký → quyên góp → thanh toán thành công → tiến độ tăng đúng số tiền (AC-D01)", async ({ page, request }) => {
    const campaignId = await campaignIdByTitle(request, HOA_CAMPAIGN);
    const before = await raisedAmount(request, campaignId);

    // Đăng ký qua form (B05)
    const email = `e2e.${uid()}@example.com`;
    await page.goto(`/register?next=/campaigns/${campaignId}`);
    await page.getByLabel(/Họ và tên/).fill("Nhà hảo tâm E2E");
    await page.getByLabel(/^Email/).fill(email);
    await page.getByLabel(/^Mật khẩu/).fill("matkhau123");
    await page.getByLabel(/Xác nhận mật khẩu/).fill("matkhau123");
    await page.getByLabel(/điều khoản/).check();
    await page.getByRole("button", { name: "Đăng ký" }).click();
    await expect(page).toHaveURL(new RegExp(`/campaigns/${campaignId}$`));

    await page.getByRole("link", { name: "Quyên góp tiền" }).first().click();
    await page.getByRole("button", { name: "200.000 đ" }).click();
    await page.getByLabel(/Lời nhắn/).fill("Chúc chị mau khoẻ (E2E)");
    await page.getByRole("button", { name: "Thanh toán 200.000 đ" }).click();

    // Trang thanh toán sandbox (backend)
    await expect(page.getByRole("heading", { name: "Thanh toán quyên góp" })).toBeVisible();
    await page.getByRole("button", { name: "Thanh toán thành công" }).click();

    // Sandbox tự quay về trang kết quả của FE
    await expect(page).toHaveURL(/\/donations\/\d+\/result$/, { timeout: 15_000 });
    await expect(page.getByRole("heading", { name: "Quyên góp thành công!" })).toBeVisible();
    expect(await raisedAmount(request, campaignId)).toBe(before + 200_000);

    await page.getByRole("link", { name: "Lịch sử quyên góp" }).click();
    const row = page.getByRole("listitem").filter({ hasText: HOA_CAMPAIGN }).first();
    await expect(row.getByText("200.000 đ")).toBeVisible();
    await expect(row.getByText("Thành công")).toBeVisible();
  });

  test("thanh toán thất bại → không cộng tiền (AC-D02), có nút thử lại", async ({ page, request }) => {
    const campaignId = await campaignIdByTitle(request, HOA_CAMPAIGN);
    const before = await raisedAmount(request, campaignId);
    await signIn(page, (await registerViaApi(request)).token);

    await page.goto(`/campaigns/${campaignId}/donate`);
    await page.getByLabel(/Hoặc nhập số khác/).fill("75000");
    await page.getByRole("button", { name: "Thanh toán 75.000 đ" }).click();
    await page.getByRole("button", { name: "Thanh toán thất bại" }).click();

    await expect(page.getByRole("heading", { name: "Thanh toán thất bại" })).toBeVisible({ timeout: 15_000 });
    expect(await raisedAmount(request, campaignId)).toBe(before);
    await page.getByRole("link", { name: "Thử lại" }).click();
    await expect(page).toHaveURL(new RegExp(`/campaigns/${campaignId}/donate$`));
  });

  test("bấm Thanh toán liên tục chỉ tạo 1 giao dịch (AC-D03)", async ({ page, request }) => {
    const campaignId = await campaignIdByTitle(request, HOA_CAMPAIGN);
    const donor = await registerViaApi(request);
    await signIn(page, donor.token);

    await page.goto(`/campaigns/${campaignId}/donate`);
    const pay = page.getByRole("button", { name: /Thanh toán 100\.000 đ/ });
    await pay.dblclick();
    await expect(page.getByRole("heading", { name: "Thanh toán quyên góp" })).toBeVisible();

    const mine = await request.get(`${process.env.E2E_API_URL ?? "http://localhost:8000"}/api/v1/donations/me`, {
      headers: { Authorization: `Bearer ${donor.token.access_token}` },
    });
    expect((await mine.json()).total).toBe(1);
  });
});
