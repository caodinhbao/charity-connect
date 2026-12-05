import { expect, test } from "@playwright/test";

import { ADMIN, API_URL, loginViaApi, signIn, uid } from "./helpers";

test("Admin: tạo chiến dịch từ hồ sơ đã duyệt → công khai → khách thấy → đóng (UC05)", async ({ page, request }) => {
  const title = `Chiến dịch E2E ${uid()}`;
  const admin = await loginViaApi(request, ADMIN.email, ADMIN.password);
  const auth = { Authorization: `Bearer ${admin.access_token}` };
  let id: string | undefined;

  try {
    await signIn(page, admin);
    await page.goto("/admin/campaigns/new");
    // Hồ sơ đủ điều kiện từ seed (Tùng; Minh – chiến dịch cũ đã đóng). Cuối test luôn đóng
    // chiến dịch → hồ sơ được giải phóng, chạy lại được.
    await page.getByRole("button", { name: /^Hồ sơ #\d+/ }).first().click();
    await page.getByLabel(/Tiêu đề/).fill(title);
    await page.getByLabel(/Mô tả công khai/).fill("Hỗ trợ sinh hoạt phí cho gia đình (kiểm thử E2E).");
    await page.getByLabel(/Mục tiêu/).fill("20.000.000");
    const end = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
    await page.getByLabel(/Ngày kết thúc/).fill(end);
    await page.getByRole("button", { name: "+ Thêm hiện vật" }).click();
    await page.getByLabel("Tên hiện vật 1").fill("Gạo");
    await page.getByLabel("Đơn vị").fill("kg");
    await page.getByLabel("Số lượng").fill("50");
    await page.getByRole("button", { name: "Lưu nháp" }).click();

    await expect(page).toHaveURL(/\/admin\/campaigns\/\d+$/);
    id = page.url().split("/").pop();

    // Bản nháp: khách chưa thấy (BR-C03)
    expect((await request.get(`${API_URL}/api/v1/campaigns/${id}`)).status()).toBe(404);

    await page.getByRole("button", { name: "Công khai" }).click();
    await page.getByRole("button", { name: "Xác nhận công khai" }).click();
    await expect(page.getByText("Chiến dịch đã công khai: chỉ sửa được mô tả và đánh dấu nổi bật.")).toBeVisible();
    await expect(page.getByLabel(/Mục tiêu/)).toBeDisabled(); // FR-CAM-04

    // Khách xem được
    const guest = await page.context().browser()!.newPage();
    await guest.goto(`/campaigns/${id}`);
    await expect(guest.getByRole("heading", { name: title })).toBeVisible();
    await expect(guest.getByText("20.000.000 đ").filter({ visible: true }).first()).toBeVisible();
    await guest.close();

    // Đóng sớm kèm lý do
    await page.getByRole("button", { name: "Đóng chiến dịch…" }).click();
    await page.getByLabel(/Lý do đóng/).fill("Kết thúc kiểm thử E2E");
    await page.getByRole("button", { name: "Xác nhận đóng" }).click();
    await expect(page.getByText(/Lý do: Kết thúc kiểm thử E2E/)).toBeVisible();
  } finally {
    // Test lỗi giữa chừng: vẫn đóng chiến dịch để không giữ hồ sơ (lỗi 409 nếu đã đóng – bỏ qua)
    if (id) {
      await request.post(`${API_URL}/api/v1/campaigns/${id}/close`, {
        headers: auth, data: { reason: "Dọn dữ liệu kiểm thử E2E" },
      });
    }
  }
});
