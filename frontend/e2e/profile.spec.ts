import { expect, test } from "@playwright/test";

import { ADMIN, API_URL, loginViaApi, registerViaApi, signIn, TINY_PNG, uid } from "./helpers";

test("người cần hỗ trợ: tạo hồ sơ → gửi → Admin yêu cầu bổ sung → bổ sung, gửi lại → bị từ chối có lý do (UC02, C02)", async ({ page, request }) => {
  const name = `Người cần hỗ trợ ${uid()}`;
  const user = await registerViaApi(request, name);
  const admin = await loginViaApi(request, ADMIN.email, ADMIN.password);
  const decide = (id: string, decision: string, note: string) =>
    request.post(`${API_URL}/api/v1/verification/profiles/${id}/decision`, {
      headers: { Authorization: `Bearer ${admin.access_token}` }, data: { decision, note },
    });

  await signIn(page, user.token);
  await page.goto("/");
  await page.getByRole("link", { name: "Gửi hồ sơ cần hỗ trợ" }).click();
  await expect(page).toHaveURL(/\/profiles\/new$/);
  const form = page.getByRole("form", { name: "Hồ sơ cần hỗ trợ" });

  // Thiếu thông tin → báo lỗi tại chỗ, chưa gửi gì
  await form.getByRole("button", { name: "Gửi hồ sơ" }).click();
  await expect(form.getByText("Vui lòng nhập họ và tên")).toBeVisible();
  await expect(form.getByText(/ít nhất 1 minh chứng/)).toBeVisible();

  // 1. Lưu nháp trước (chưa đủ trường) → URL thành /profiles/<id>/edit
  await form.getByLabel(/Họ và tên/).fill(name);
  await form.getByRole("button", { name: "Lưu bản nháp" }).click();
  await expect(page.getByText("Đã lưu bản nháp")).toBeVisible();
  await expect(page).toHaveURL(/\/profiles\/\d+\/edit$/);
  const id = page.url().match(/profiles\/(\d+)\/edit/)![1];

  // 2. Điền đủ + minh chứng → gửi → trang trạng thái
  await form.getByLabel(/Số điện thoại/).fill("0901 234 567");
  await form.getByLabel(/Địa chỉ liên hệ/).fill("Xã Hương Phong, Huế");
  await form.getByLabel(/Mô tả hoàn cảnh/).fill("Gia đình có người bệnh nặng, thu nhập thấp (kiểm thử E2E).");
  await form.getByLabel(/Nhu cầu hỗ trợ/).fill("Chi phí điều trị 3 tháng.");
  await form.getByLabel("Tải lên minh chứng").setInputFiles({ name: "giay-xac-nhan.png", mimeType: "image/png", buffer: TINY_PNG });
  await form.getByRole("button", { name: "Gửi hồ sơ" }).click();
  await expect(page).toHaveURL(new RegExp(`/profiles/${id}$`));
  await expect(page.getByText("Đang chờ xác minh", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /giay-xac-nhan\.png/ })).toBeVisible();

  // Danh sách "Hồ sơ của tôi" (menu tài khoản)
  await page.goto("/profiles");
  await expect(page.getByRole("link", { name: `Hồ sơ #${id} – ${name}` })).toBeVisible();
  await expect(page.getByText("Chờ xác minh", { exact: true })).toBeVisible();

  // 3. Admin yêu cầu bổ sung (giao diện duyệt là task C04) → người dùng thấy lý do, bổ sung
  expect((await decide(id, "request_info", "Bổ sung giấy xác nhận của UBND xã")).ok()).toBeTruthy();
  await page.goto(`/profiles/${id}`);
  await expect(page.getByText("Bổ sung giấy xác nhận của UBND xã")).toBeVisible();
  await page.getByRole("link", { name: "Bổ sung thông tin" }).click();
  await expect(form.getByText("Bổ sung giấy xác nhận của UBND xã")).toBeVisible();
  await form.getByLabel("Tải lên minh chứng").setInputFiles({ name: "xac-nhan-ubnd.png", mimeType: "image/png", buffer: TINY_PNG });
  await form.getByRole("button", { name: "Gửi hồ sơ" }).click();
  await expect(page).toHaveURL(new RegExp(`/profiles/${id}$`));
  await expect(page.getByText("Đang chờ xác minh", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /xac-nhan-ubnd\.png/ })).toBeVisible();

  // 4. Từ chối có lý do (cũng để hồ sơ test không thành hồ sơ đủ điều kiện lập chiến dịch)
  expect((await decide(id, "reject", "Kiểm thử E2E – không thuộc phạm vi hỗ trợ")).ok()).toBeTruthy();
  await page.reload();
  await expect(page.getByText("Hồ sơ bị từ chối")).toBeVisible();
  await expect(page.getByText(/Lý do: Kiểm thử E2E/)).toBeVisible();
  await expect(page.getByRole("link", { name: /Bổ sung|Tiếp tục/ })).toHaveCount(0);
});

test("hồ sơ của người khác không xem được", async ({ page, request }) => {
  const owner = await registerViaApi(request);
  const created = await request.post(`${API_URL}/api/v1/profiles`, {
    headers: { Authorization: `Bearer ${owner.token.access_token}` }, data: { full_name: "Bí mật" },
  });
  const id = (await created.json()).id;

  await signIn(page, (await registerViaApi(request)).token);
  await page.goto(`/profiles/${id}`);
  await expect(page.getByText("Không tìm thấy hồ sơ")).toBeVisible();
  await expect(page.getByText("Bí mật")).toHaveCount(0);
});
