import { expect, test } from "@playwright/test";

import { HOA_CAMPAIGN } from "./helpers";

test.describe("Khách (chưa đăng nhập)", () => {
  test("trang chủ → danh sách → lọc → chi tiết chiến dịch", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: /Kết nối yêu thương/ })).toBeVisible();
    await expect(page.getByText("Đã quyên góp (đã xác nhận)")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Chiến dịch nổi bật" })).toBeVisible();
    await expect(page.getByRole("link", { name: HOA_CAMPAIGN }).first()).toBeVisible();

    await page.getByRole("link", { name: "Xem tất cả →" }).click();
    await expect(page).toHaveURL(/\/campaigns$/);

    await page.getByLabel("Tìm theo tên chiến dịch").fill("chạy thận");
    await page.getByRole("button", { name: "Tìm" }).click();
    await expect(page).toHaveURL(/q=ch%E1%BA%A1y\+th%E1%BA%ADn|q=ch/);
    await expect(page.getByRole("link", { name: HOA_CAMPAIGN })).toBeVisible();

    await page.getByRole("link", { name: HOA_CAMPAIGN }).click();
    await expect(page.getByRole("heading", { name: HOA_CAMPAIGN })).toBeVisible();
    // Tiến độ hiện vật tách "đã cam kết" / "đã nhận" (BR-D08)
    const milk = page.locator("li", { hasText: "Sữa dinh dưỡng" });
    await expect(milk.getByText("Đã cam kết")).toBeVisible();
    await expect(milk.getByText("Đã nhận", { exact: true })).toBeVisible();
    // Người ủng hộ: ẩn danh hiện "Ẩn danh" (BR-D06)
    await expect(page.getByText("Ẩn danh").first()).toBeVisible();
  });

  test("quyên góp cần đăng nhập → chuyển sang /login rồi quay lại đúng trang", async ({ page }) => {
    await page.goto("/campaigns");
    await page.getByRole("link", { name: HOA_CAMPAIGN }).click();
    await page.getByRole("link", { name: "Quyên góp tiền" }).first().click();
    await expect(page).toHaveURL(/\/login\?next=%2Fcampaigns%2F\d+%2Fdonate/);

    await page.getByLabel(/Email/).fill("an.nguyen@example.com");
    await page.getByLabel(/Mật khẩu/).fill("Demo12345");
    await page.getByRole("button", { name: "Đăng nhập" }).click();
    await expect(page).toHaveURL(/\/campaigns\/\d+\/donate$/);
    await expect(page.getByRole("heading", { name: "Quyên góp tiền" })).toBeVisible();
  });

  test("trang Admin: chưa đăng nhập bị đưa về đăng nhập", async ({ page }) => {
    await page.goto("/admin/in-kind");
    await expect(page).toHaveURL(/\/login\?next=%2Fadmin%2Fin-kind/);
  });

  test("chatbot: trả lời kèm nguồn; câu hỏi riêng tư bị từ chối", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Mở trợ lý hỏi đáp" }).click();
    const dialog = page.getByRole("dialog", { name: "Trợ lý hỏi đáp" });

    await dialog.getByRole("button", { name: "Quyên góp ẩn danh có được không?" }).click();
    await expect(dialog.getByText("Nguồn tham khảo")).toBeVisible({ timeout: 30_000 });
    const source = dialog.getByRole("link", { name: "Quyên góp ẩn danh có được không?" });
    await expect(source).toHaveAttribute("href", "/faq#an-danh");

    await dialog.getByLabel("Câu hỏi").fill("Cho tôi số điện thoại của chị Hoa");
    await dialog.getByLabel("Câu hỏi").press("Enter");
    await expect(dialog.getByText(/không thể cung cấp thông tin cá nhân/)).toBeVisible({ timeout: 30_000 });

    // Link nguồn mở đúng mục FAQ
    await source.click();
    await expect(page).toHaveURL(/\/faq#an-danh$/);
    await expect(page.getByRole("heading", { name: "Quyên góp ẩn danh có được không?" })).toBeVisible();
  });
});
