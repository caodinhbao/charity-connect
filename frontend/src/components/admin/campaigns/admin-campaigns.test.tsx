import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { EditCampaign } from "@/components/admin/campaigns/EditCampaign";
import { NewCampaign } from "@/components/admin/campaigns/NewCampaign";
import { ToastProvider } from "@/components/ui";
import type { CampaignAdmin } from "@/lib/api/campaigns";
import {
  changedFields,
  emptyForm,
  formFromCampaign,
  PUBLISHED_EDITABLE,
  toInput,
  validateCampaign,
} from "@/lib/campaignForm";

const nav = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, replace: nav.push }),
  usePathname: () => "/admin/campaigns",
  useSearchParams: () => new URLSearchParams(),
}));

const fetchMock = vi.fn<typeof fetch>();

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}
function writes() {
  return fetchMock.mock.calls.filter(([, init]) => init?.method && init.method !== "GET");
}

const TODAY = "2027-01-10";
vi.mock("@/lib/api/donations", async (orig) => ({
  ...(await orig<typeof import("@/lib/api/donations")>()),
  todayVN: () => TODAY,
}));

function campaign(over: Partial<CampaignAdmin> = {}): CampaignAdmin {
  return {
    id: 4, title: "Bếp ăn bệnh viện", description: "Mô tả cũ", category: "y-te", region: "Huế",
    goal_amount: 20_000_000, raised_amount: 0, progress_percent: 0, start_date: "2027-01-10", end_date: "2027-02-10",
    days_left: 31, status: "draft", is_accepting_donations: false, is_featured: false, cover_url: null,
    needed_items: [{ id: 1, name: "Gạo", unit: "kg", quantity: 100, pledged_quantity: 0, received_quantity: 0, remaining_quantity: 100 }],
    published_at: null, closed_at: null, closed_reason: null,
    profile_id: 9, stored_status: "draft", created_by: 1, created_at: "2027-01-01T00:00:00Z", updated_at: "2027-01-01T00:00:00Z",
    ...over,
  };
}

function route(handlers: Record<string, (init?: RequestInit) => Response>) {
  fetchMock.mockImplementation(async (input, init) => {
    const url = new URL(String(input));
    const key = `${init?.method ?? "GET"} ${url.pathname}`;
    const h = handlers[key];
    if (h) return h(init);
    if (url.pathname.endsWith("/filters")) return json({ categories: ["y-te"], regions: ["Huế"] });
    return json({ error: { code: "not_found", message: "x", details: null } }, 404);
  });
}

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
  nav.push.mockReset();
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("campaignForm", () => {
  const base = { ...emptyForm(TODAY), title: "A", description: "B", goal_amount: "50.000.000", end_date: "2027-02-01" };

  it("hợp lệ → chuyển sang dữ liệu API", () => {
    const v = { ...base, category: "  ", needed_items: [{ name: " Gạo ", unit: "kg", quantity: "10" }] };
    expect(validateCampaign(v, TODAY)).toEqual({});
    expect(toInput(v)).toMatchObject({ goal_amount: 50_000_000, category: null, needed_items: [{ name: "Gạo", unit: "kg", quantity: 10 }] });
  });

  it("lỗi theo đúng tên trường backend", () => {
    const v = {
      ...base, goal_amount: "1,5", end_date: TODAY,
      needed_items: [{ name: "Gạo", unit: "kg", quantity: "0" }, { name: "gạo", unit: "", quantity: "2" }],
    };
    expect(validateCampaign(v, TODAY)).toEqual({
      goal_amount: "Mục tiêu phải là số nguyên VND lớn hơn 0",
      end_date: "Ngày kết thúc phải sau ngày bắt đầu",
      "needed_items.0.quantity": "Số nguyên > 0",
      "needed_items.1.name": "Tên hiện vật bị trùng",
      "needed_items.1.unit": "Nhập đơn vị",
    });
  });

  it("chỉ gửi trường đã đổi; đã công khai chỉ gửi mô tả + nổi bật", () => {
    const orig = formFromCampaign(campaign());
    const cur = { ...orig, title: "Mới", description: "Mô tả mới", is_featured: true };
    expect(changedFields(orig, cur)).toEqual({ title: "Mới", description: "Mô tả mới", is_featured: true });
    expect(changedFields(orig, cur, PUBLISHED_EDITABLE)).toEqual({ description: "Mô tả mới", is_featured: true });
    expect(changedFields(orig, orig)).toEqual({});
  });
});

describe("NewCampaign (S-C05)", () => {
  it("chọn hồ sơ đã duyệt → điền → lưu nháp → sang trang quản lý", async () => {
    route({
      "GET /api/v1/campaigns/eligible-profiles": () => json([{ id: 9, full_name: "Chị B", support_needs: "Cần viện phí" }]),
      "POST /api/v1/campaigns": () => json(campaign({ id: 15 }), 201),
    });
    render(<ToastProvider><NewCampaign /></ToastProvider>);

    await userEvent.click(await screen.findByRole("button", { name: /Hồ sơ #9/ }));
    expect((screen.getByLabelText(/Mô tả công khai/) as HTMLTextAreaElement).value).toBe("Cần viện phí");

    await userEvent.type(screen.getByLabelText(/Tiêu đề/), "Viện phí cho mẹ chị B");
    await userEvent.type(screen.getByLabelText(/Mục tiêu/), "30000000");
    await userEvent.type(screen.getByLabelText(/Ngày kết thúc/), "2027-03-01");
    await userEvent.click(screen.getByRole("button", { name: "+ Thêm hiện vật" }));
    await userEvent.type(screen.getByLabelText("Tên hiện vật 1"), "Sữa");
    await userEvent.type(screen.getByLabelText("Đơn vị"), "hộp");
    await userEvent.type(screen.getByLabelText("Số lượng"), "20");
    await userEvent.click(screen.getByRole("button", { name: "Lưu nháp" }));

    await waitFor(() => expect(nav.push).toHaveBeenCalledWith("/admin/campaigns/15"));
    expect(JSON.parse(String(writes()[0][1]!.body))).toEqual({
      profile_id: 9, title: "Viện phí cho mẹ chị B", description: "Cần viện phí", goal_amount: 30_000_000,
      category: null, region: null, start_date: TODAY, end_date: "2027-03-01",
      needed_items: [{ name: "Sữa", unit: "hộp", quantity: 20 }],
    });
  });

  it("không có hồ sơ đủ điều kiện", async () => {
    route({ "GET /api/v1/campaigns/eligible-profiles": () => json([]) });
    render(<ToastProvider><NewCampaign /></ToastProvider>);
    expect(await screen.findByText("Chưa có hồ sơ nào đủ điều kiện")).toBeTruthy();
  });

  it("?profile= từ trang duyệt hồ sơ → chọn sẵn hồ sơ; hồ sơ không đủ điều kiện → để Admin chọn", async () => {
    route({ "GET /api/v1/campaigns/eligible-profiles": () => json([{ id: 9, full_name: "Chị B", support_needs: "Cần viện phí" }]) });
    render(<ToastProvider><NewCampaign profileId={9} /></ToastProvider>);
    expect(await screen.findByText("Hồ sơ #9 – Chị B")).toBeTruthy();
    expect((screen.getByLabelText(/Mô tả công khai/) as HTMLTextAreaElement).value).toBe("Cần viện phí");
    cleanup();

    render(<ToastProvider><NewCampaign profileId={99} /></ToastProvider>);
    expect(await screen.findByRole("button", { name: /Hồ sơ #9/ })).toBeTruthy();
  });

  it("thiếu tiêu đề → báo lỗi, không gọi API", async () => {
    route({ "GET /api/v1/campaigns/eligible-profiles": () => json([{ id: 9, full_name: null, support_needs: null }]) });
    render(<ToastProvider><NewCampaign /></ToastProvider>);
    await userEvent.click(await screen.findByRole("button", { name: /Hồ sơ #9/ }));
    await userEvent.click(screen.getByRole("button", { name: "Lưu nháp" }));
    expect(screen.getByText("Vui lòng nhập tiêu đề")).toBeTruthy();
    expect(writes()).toHaveLength(0);
  });
});

describe("EditCampaign (S-C05 sửa, S-C06)", () => {
  it("bản nháp: sửa → PATCH chỉ trường đổi; công khai cần xác nhận", async () => {
    route({
      "GET /api/v1/campaigns/4": () => json(campaign()),
      "PATCH /api/v1/campaigns/4": () => json(campaign({ title: "Tên mới", updated_at: "2027-01-02T00:00:00Z" })),
      "POST /api/v1/campaigns/4/publish": () => json(campaign({ title: "Tên mới", status: "published", stored_status: "published", updated_at: "2027-01-03T00:00:00Z" })),
    });
    render(<ToastProvider><EditCampaign id={4} /></ToastProvider>);

    const title = await screen.findByLabelText(/Tiêu đề/);
    await userEvent.clear(title);
    await userEvent.type(title, "Tên mới");
    expect(screen.getByText("Lưu thay đổi trước khi công khai.")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Lưu thay đổi" }));

    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(JSON.parse(String(writes()[0][1]!.body))).toEqual({ title: "Tên mới" });

    await userEvent.click(await screen.findByRole("button", { name: "Công khai" }));
    await userEvent.click(screen.getByRole("button", { name: "Xác nhận công khai" }));
    expect(await screen.findByText(/chỉ sửa được mô tả và đánh dấu nổi bật/)).toBeTruthy();
    expect(String(writes()[1][0])).toMatch(/\/campaigns\/4\/publish$/);
  });

  it("đã công khai: khoá mục tiêu/ngày/hiện vật; đóng chiến dịch bắt buộc lý do", async () => {
    route({
      "GET /api/v1/campaigns/4": () => json(campaign({ status: "published", stored_status: "published" })),
      "POST /api/v1/campaigns/4/close": () => json(campaign({ status: "closed", stored_status: "closed", closed_reason: "Đủ kinh phí", updated_at: "2027-01-05T00:00:00Z" })),
    });
    render(<ToastProvider><EditCampaign id={4} /></ToastProvider>);

    expect((await screen.findByLabelText(/Mục tiêu/)).hasAttribute("disabled")).toBe(true);
    expect(screen.getByLabelText(/Ngày kết thúc/).hasAttribute("disabled")).toBe(true);
    expect(screen.getByLabelText(/Mô tả công khai/).hasAttribute("disabled")).toBe(false);
    expect(screen.queryByRole("button", { name: "+ Thêm hiện vật" })).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: "Đóng chiến dịch…" }));
    await userEvent.click(screen.getByRole("button", { name: "Xác nhận đóng" }));
    expect(screen.getByText("Vui lòng nhập lý do đóng")).toBeTruthy();
    expect(writes()).toHaveLength(0);

    await userEvent.type(screen.getByLabelText(/Lý do đóng/), "Đủ kinh phí");
    await userEvent.click(screen.getByRole("button", { name: "Xác nhận đóng" }));
    expect(await screen.findByText(/Lý do: Đủ kinh phí/)).toBeTruthy();
    expect(JSON.parse(String(writes()[0][1]!.body))).toEqual({ reason: "Đủ kinh phí" });
    expect(screen.queryByRole("button", { name: "Lưu thay đổi" })).toBeNull(); // đã đóng → chỉ xem
  });

  it("ảnh bìa bản nháp tải qua API kèm token", async () => {
    localStorage.setItem("cc.auth", JSON.stringify({ token: "admin-tok", expiresAt: Date.now() + 3_600_000 }));
    URL.createObjectURL = vi.fn(() => "blob:cover");
    URL.revokeObjectURL = vi.fn();
    route({
      "GET /api/v1/campaigns/4": () => json(campaign({ cover_url: "/api/v1/campaigns/4/cover" })),
      "GET /api/v1/campaigns/4/cover": () => new Response(new Blob(["x"], { type: "image/png" }), { headers: { "Content-Type": "image/png" } }),
    });
    render(<ToastProvider><EditCampaign id={4} /></ToastProvider>);

    const img = await screen.findByAltText("Ảnh bìa hiện tại");
    expect(img.getAttribute("src")).toBe("blob:cover");
    const coverCall = fetchMock.mock.calls.find(([u]) => String(u).endsWith("/cover"))!;
    expect((coverCall[1]!.headers as Record<string, string>).Authorization).toBe("Bearer admin-tok");
  });
});
