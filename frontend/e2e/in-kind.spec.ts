import { expect, test } from "@playwright/test";

import {
  ADMIN,
  campaignIdByTitle,
  HOA_CAMPAIGN,
  loginViaApi,
  registerViaApi,
  signIn,
  TINY_PNG,
  uid,
} from "./helpers";

test("hiện vật: cam kết → Admin tiếp nhận (nhận thiếu) → bàn giao có minh chứng → nhà hảo tâm thấy (AC-D04, AC-D05)", async ({ page, request }) => {
  const campaignId = await campaignIdByTitle(request, HOA_CAMPAIGN);
  const donorName = `Nhà hảo tâm ${uid()}`;
  const donor = await registerViaApi(request, donorName);

  // 1. Nhà hảo tâm cam kết
  await signIn(page, donor.token);
  await page.goto(`/campaigns/${campaignId}`);
  await page.getByRole("link", { name: "Quyên góp hiện vật" }).first().click();
  // Nhãn option có số "còn thiếu" thay đổi theo dữ liệu → chọn theo value của option chứa tên món
  const milkValue = await page.locator("select[name=item_id] option", { hasText: "Sữa dinh dưỡng" }).getAttribute("value");
  await page.getByLabel(/Hiện vật/).selectOption(milkValue!);
  await page.getByLabel(/Số lượng/).fill("5");
  await page.getByLabel(/Gửi bưu điện/).check();
  await page.getByRole("button", { name: "Cam kết" }).click();
  await expect(page.getByText(/Đã ghi nhận cam kết #\d+/)).toBeVisible();
  await expect(page.getByText("Hướng dẫn gửi hàng")).toBeVisible();

  // 2. Admin tiếp nhận 4/5 rồi bàn giao
  await signIn(page, await loginViaApi(request, ADMIN.email, ADMIN.password));
  await page.goto("/admin/in-kind");
  const card = page.getByRole("listitem").filter({ hasText: donorName });
  await card.getByRole("button", { name: "Đã tiếp nhận" }).click();
  await card.getByLabel(/Số lượng thực nhận/).fill("4");
  await card.getByRole("button", { name: "Xác nhận đã tiếp nhận" }).click();
  await expect(card.getByText(/thực nhận\s*4/)).toBeVisible();

  await card.getByRole("button", { name: "Đã bàn giao" }).click();
  await card.getByRole("button", { name: "Xác nhận đã bàn giao" }).click();
  await expect(card.getByText("Cần tải lên ảnh hoặc biên bản bàn giao")).toBeVisible(); // UC07-E3
  await card.getByLabel(/Minh chứng bàn giao/).setInputFiles({ name: "ban-giao.png", mimeType: "image/png", buffer: TINY_PNG });
  await card.getByRole("button", { name: "Xác nhận đã bàn giao" }).click();
  await expect(card.getByText("Đã bàn giao")).toBeVisible();

  // 3. Nhà hảo tâm thấy trạng thái mới + tải được minh chứng
  await signIn(page, donor.token);
  await page.goto("/account/donations?tab=in-kind");
  const row = page.getByRole("listitem").filter({ hasText: "Sữa dinh dưỡng" });
  await expect(row.getByText("Đã bàn giao")).toBeVisible();
  await expect(row.getByText("(thực nhận 4)")).toBeVisible();
  const download = page.waitForEvent("download");
  await row.getByRole("button", { name: "Xem minh chứng bàn giao" }).click();
  expect((await download).suggestedFilename()).toMatch(/minh-chung-ban-giao-\d+\.png/);
});
