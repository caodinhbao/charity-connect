import { expect, test, type APIRequestContext } from "@playwright/test";

import { ADMIN, API_URL, loginViaApi, registerViaApi, signIn, TINY_PNG, uid } from "./helpers";

function todayVN(): string {
  return new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
}

/** Người cần hỗ trợ gửi hồ sơ đầy đủ qua API (giao diện gửi hồ sơ đã có kịch bản riêng – profile.spec) */
async function submitProfile(request: APIRequestContext, token: string, name: string): Promise<number> {
  const headers = { Authorization: `Bearer ${token}` };
  const created = await request.post(`${API_URL}/api/v1/profiles`, {
    headers,
    data: {
      full_name: name, phone: "0901 999 888", address: "Xã Phong Điền, Huế",
      situation: "Mẹ đơn thân, con bị bệnh tim bẩm sinh (kiểm thử E2E).", support_needs: "Chi phí phẫu thuật.",
    },
  });
  expect(created.ok()).toBeTruthy();
  const id: number = (await created.json()).id;
  const doc = await request.post(`${API_URL}/api/v1/profiles/${id}/documents`, {
    headers, multipart: { file: { name: "benh-an.png", mimeType: "image/png", buffer: TINY_PNG } },
  });
  expect(doc.ok()).toBeTruthy();
  expect((await request.post(`${API_URL}/api/v1/profiles/${id}/submit`, { headers })).ok()).toBeTruthy();
  return id;
}

test("luồng TV1: hồ sơ → Admin yêu cầu bổ sung → duyệt → tạo chiến dịch → quyên góp → chi → báo cáo công khai (F02, C04)", async ({ page, request }) => {
  test.setTimeout(120_000);
  const name = `Mẹ bé E2E ${uid()}`;
  const owner = await registerViaApi(request, name);
  const profileId = await submitProfile(request, owner.token.access_token, name);
  const admin = await loginViaApi(request, ADMIN.email, ADMIN.password);
  const adminAuth = { Authorization: `Bearer ${admin.access_token}` };
  let campaignId: string | undefined;

  try {
    // 1. Admin mở trang duyệt hồ sơ, tìm hồ sơ, xem minh chứng
    await signIn(page, admin);
    await page.goto("/admin");
    await page.getByRole("link", { name: "Duyệt hồ sơ" }).click();
    await expect(page).toHaveURL(/\/admin\/verification$/);
    await page.getByLabel("Tìm theo mã hồ sơ hoặc họ tên").fill(name);
    await page.getByRole("button", { name: "Tìm" }).click();
    await page.getByRole("link", { name: new RegExp(`#${profileId} – ${name}`) }).click();
    const detail = page.getByRole("region", { name: "Chi tiết hồ sơ" });
    await expect(detail.getByText("0901 999 888")).toBeVisible();
    await expect(detail.getByRole("button", { name: "Tải benh-an.png" })).toBeVisible();

    // 2. Yêu cầu bổ sung: thiếu lý do bị chặn; có lý do → xác nhận
    await detail.getByRole("button", { name: "Yêu cầu bổ sung" }).click();
    await expect(detail.getByText("Phải ghi lý do khi từ chối hoặc yêu cầu bổ sung")).toBeVisible();
    await detail.getByLabel("Lý do / ghi chú xử lý").fill("Bổ sung giấy xác nhận của bệnh viện");
    await detail.getByRole("button", { name: "Yêu cầu bổ sung" }).click();
    await detail.getByRole("button", { name: "Xác nhận" }).click();
    await expect(page.getByText(`Đã yêu cầu bổ sung hồ sơ #${profileId}`)).toBeVisible();
    await expect(detail.getByText("Đang chờ người nộp bổ sung")).toBeVisible();

    // 3. Người nộp gửi lại (đã đủ trường) → Admin phê duyệt
    const resubmit = await request.post(`${API_URL}/api/v1/profiles/${profileId}/submit`, {
      headers: { Authorization: `Bearer ${owner.token.access_token}` },
    });
    expect(resubmit.ok()).toBeTruthy();
    await page.reload();
    await detail.getByRole("button", { name: "Phê duyệt" }).click();
    await detail.getByRole("button", { name: "Xác nhận" }).click();
    await expect(page.getByText(`Đã phê duyệt hồ sơ #${profileId}`)).toBeVisible();
    await expect(detail.getByText("Lịch sử xác minh")).toBeVisible();
    await expect(detail.getByText("Bổ sung giấy xác nhận của bệnh viện")).toBeVisible();

    // 4. Tạo chiến dịch từ hồ sơ vừa duyệt (chọn sẵn hồ sơ) → công khai
    await detail.getByRole("link", { name: "Tạo chiến dịch" }).click();
    await expect(page.getByText(`Hồ sơ #${profileId} – ${name}`)).toBeVisible();
    const title = `Phẫu thuật tim E2E ${uid()}`;
    await page.getByLabel(/Tiêu đề/).fill(title);
    await page.getByLabel(/Mô tả công khai/).fill("Hỗ trợ chi phí phẫu thuật tim cho bé (kiểm thử E2E).");
    await page.getByLabel(/Mục tiêu/).fill("50.000.000");
    await page.getByLabel(/Ngày kết thúc/).fill(new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10));
    await page.getByRole("button", { name: "Lưu nháp" }).click();
    await expect(page).toHaveURL(/\/admin\/campaigns\/\d+$/);
    campaignId = page.url().split("/").pop();
    await page.getByRole("button", { name: "Công khai" }).click();
    await page.getByRole("button", { name: "Xác nhận công khai" }).click();
    await expect(page.getByText(/Chiến dịch đã công khai/)).toBeVisible();

    // 5. Nhà hảo tâm quyên góp 3.000.000 đ qua sandbox (giao diện quyên góp có kịch bản riêng)
    const donor = await registerViaApi(request);
    const donation = await request.post(`${API_URL}/api/v1/donations`, {
      headers: { Authorization: `Bearer ${donor.token.access_token}` },
      data: { campaign_id: Number(campaignId), amount: 3_000_000, idempotency_key: `e2e-${uid()}` },
    });
    expect(donation.status(), await donation.text()).toBe(201);
    const ref = String((await donation.json()).payment_url).split("/").pop(); // "/api/v1/sandbox/pay/<ref>"
    const paid = await request.post(`${API_URL}/api/v1/sandbox/pay/${ref}`, { form: { result: "success" } });
    expect(paid.ok()).toBeTruthy();

    // 6. Admin ghi khoản chi 1.200.000 đ kèm chứng từ công khai (giao diện: admin-expense.spec)
    const expense = await request.post(`${API_URL}/api/v1/finance/expenses`, {
      headers: adminAuth,
      multipart: {
        campaign_id: campaignId!, amount: "1200000", spent_on: todayVN(), description: "Tạm ứng viện phí đợt 1",
        payee: "Bệnh viện Nhi Trung ương", receipt_public: "true",
        file: { name: "hoa-don.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 e2e") },
      },
    });
    expect(expense.status(), await expense.text()).toBe(201);

    // 7. Khách kiểm tra báo cáo công khai: thu = 3.000.000, chi = 1.200.000, số dư = 1.800.000
    const guest = await page.context().browser()!.newPage();
    await guest.goto(`/campaigns/${campaignId}`);
    await guest.getByRole("link", { name: "Xem thu chi công khai →" }).filter({ visible: true }).first().click();
    const stats = guest.getByRole("region", { name: "Số liệu tổng" });
    await expect(stats.getByText("3.000.000 đ").first()).toBeVisible();
    await expect(stats.getByText("1.200.000 đ")).toBeVisible();
    await expect(stats.getByText("1.800.000 đ")).toBeVisible();
    await expect(guest.getByRole("row").filter({ hasText: "Tạm ứng viện phí đợt 1" })).toBeVisible();
    // Báo cáo công khai không lộ thông tin riêng tư của hồ sơ
    await expect(guest.getByText("0901 999 888")).toHaveCount(0);
    await expect(guest.getByText("Xã Phong Điền")).toHaveCount(0);
    await guest.close();
  } finally {
    // Đóng chiến dịch để không để lại chiến dịch đang mở (409 nếu chưa tạo / đã đóng – bỏ qua)
    if (campaignId) {
      await request.post(`${API_URL}/api/v1/campaigns/${campaignId}/close`, {
        headers: adminAuth, data: { reason: "Kết thúc kiểm thử E2E" },
      });
    }
  }
});

test("Admin từ chối hồ sơ có lý do → người nộp thấy lý do", async ({ page, request }) => {
  const name = `Người nộp E2E ${uid()}`;
  const owner = await registerViaApi(request, name);
  const profileId = await submitProfile(request, owner.token.access_token, name);

  await signIn(page, await loginViaApi(request, ADMIN.email, ADMIN.password));
  await page.goto(`/admin/verification?id=${profileId}`);
  const detail = page.getByRole("region", { name: "Chi tiết hồ sơ" });
  await detail.getByLabel("Lý do / ghi chú xử lý").fill("Hoàn cảnh không thuộc phạm vi hỗ trợ (kiểm thử E2E)");
  await detail.getByRole("button", { name: "Từ chối hồ sơ" }).click();
  await detail.getByRole("button", { name: "Xác nhận" }).click();
  await expect(page.getByText(`Đã từ chối hồ sơ #${profileId}`)).toBeVisible();

  await signIn(page, owner.token);
  await page.goto(`/profiles/${profileId}`);
  await expect(page.getByText("Hồ sơ bị từ chối")).toBeVisible();
  await expect(page.getByText(/Lý do: Hoàn cảnh không thuộc phạm vi hỗ trợ/)).toBeVisible();
});
