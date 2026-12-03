import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AdminInKind } from "@/components/admin/AdminInKind";
import { DonateForm, navigation } from "@/components/donations/DonateForm";
import { DonationHistory } from "@/components/donations/DonationHistory";
import { DonationResult, POLL_MS } from "@/components/donations/DonationResult";
import { PledgeForm } from "@/components/donations/PledgeForm";
import { ToastProvider } from "@/components/ui";
import type { Campaign } from "@/lib/api/campaigns";
import { todayVN, validateAmount, type AdminPledge, type Donation } from "@/lib/api/donations";

const nav = vi.hoisted(() => ({ replace: vi.fn(), search: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.replace, replace: nav.replace }),
  usePathname: () => "/account/donations",
  useSearchParams: () => new URLSearchParams(nav.search),
}));

const fetchMock = vi.fn<typeof fetch>();

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}
function apiError(status: number, code: string, message: string) {
  return json({ error: { code, message, details: null } }, status);
}
function page<T>(items: T[]) {
  return { items, total: items.length, page: 1, page_size: 10, total_pages: 1 };
}
function calls(method = "POST") {
  return fetchMock.mock.calls.filter(([, init]) => (init?.method ?? "GET") === method);
}
function bodyOf(i: number, method = "POST") {
  return JSON.parse(String(calls(method)[i][1]!.body));
}

const today = todayVN();
const campaign: Campaign = {
  id: 3, title: "Áo ấm cho em", description: "x", category: null, region: null,
  goal_amount: 1_000_000, raised_amount: 200_000, progress_percent: 20,
  start_date: "2026-01-01", end_date: "2099-12-31", days_left: 10, status: "published",
  is_accepting_donations: true, is_featured: false, cover_url: null,
  needed_items: [
    { id: 11, name: "Áo ấm", unit: "cái", quantity: 100, pledged_quantity: 10, received_quantity: 5, remaining_quantity: 95 },
    { id: 12, name: "Gạo", unit: "kg", quantity: 50, pledged_quantity: 0, received_quantity: 0, remaining_quantity: 50 },
  ],
  published_at: null, closed_at: null, closed_reason: null,
};

function donation(over: Partial<Donation> = {}): Donation {
  return {
    id: 9, campaign_id: 3, amount: 100_000, message: null, is_anonymous: false, status: "pending",
    payment_url: "/api/v1/sandbox/pay/abc", created_at: "2027-01-01T00:00:00Z",
    confirmed_at: null, failed_at: null, ...over,
  };
}

function pledge(over: Partial<AdminPledge> = {}): AdminPledge {
  return {
    id: 5, campaign_id: 3, item_id: 11, item_name: "Áo ấm", item_unit: "cái", campaign_title: "Áo ấm cho em",
    quantity: 10, received_quantity: null, delivery_method: "drop_off", expected_date: "2027-01-15",
    note: null, status: "pledged", received_at: null, received_note: null, delivered_at: null,
    delivery_note: null, has_delivery_proof: false, cancelled_at: null, cancel_reason: null,
    created_at: "2027-01-01T00:00:00Z", instructions: "Vui lòng mang hiện vật đến điểm tiếp nhận, báo mã #5.",
    donor_id: 2, donor_name: "Lê Văn Tốt", is_overdue: false, updated_at: "2027-01-01T00:00:00Z",
    ...over,
  };
}

function renderUI(ui: React.ReactNode) {
  return render(<ToastProvider>{ui}</ToastProvider>);
}

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
  nav.replace.mockReset();
  nav.search = "";
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("kiểm tra số tiền", () => {
  it.each([
    ["50000", 50_000],
    ["50.000", 50_000],
    ["1,000,000", 1_000_000],
    [" 10000 ", 10_000],
  ])("%s hợp lệ", (raw, amount) => expect(validateAmount(raw)).toEqual({ amount }));

  it.each([
    ["", "Vui lòng nhập số tiền"],
    ["9999", "Tối thiểu 10.000 đ"],
    ["50000.5", "Số tiền phải là số nguyên (VND)"],
    ["5.00", "Số tiền phải là số nguyên (VND)"],
    ["-50000", "Số tiền phải là số nguyên (VND)"],
    ["1000000001", "Tối đa 1.000.000.000 đ mỗi lần"],
  ])("%s → %s", (raw, error) => expect(validateAmount(raw)).toEqual({ error }));

  it("ngày hôm nay theo giờ Việt Nam", () => {
    expect(todayVN(new Date("2027-01-10T18:30:00Z"))).toBe("2027-01-11"); // 01:30 sáng ở VN
  });
});

describe("DonateForm (S-D01)", () => {
  it("tạo giao dịch rồi chuyển sang trang thanh toán sandbox", async () => {
    const assign = vi.spyOn(navigation, "assign").mockImplementation(() => {});
    fetchMock.mockResolvedValue(json(donation(), 201));
    renderUI(<DonateForm campaign={campaign} />);

    await userEvent.click(screen.getByRole("button", { name: "200.000 đ" }));
    await userEvent.type(screen.getByLabelText(/Lời nhắn/), "Chúc em mau khoẻ");
    await userEvent.click(screen.getByLabelText("Quyên góp ẩn danh"));
    await userEvent.click(screen.getByRole("button", { name: "Thanh toán 200.000 đ" }));

    await waitFor(() => expect(assign).toHaveBeenCalledWith("http://localhost:8000/api/v1/sandbox/pay/abc"));
    const body = bodyOf(0);
    expect(body).toMatchObject({ campaign_id: 3, amount: 200_000, message: "Chúc em mau khoẻ", is_anonymous: true });
    expect(body.idempotency_key).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
  });

  it("mất mạng rồi bấm lại → gửi CÙNG idempotency_key (không tạo trùng); đổi số tiền → key mới", async () => {
    vi.spyOn(navigation, "assign").mockImplementation(() => {});
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    renderUI(<DonateForm campaign={campaign} />);

    await userEvent.click(screen.getByRole("button", { name: /Thanh toán/ }));
    expect(await screen.findByText(/Không kết nối được máy chủ/)).toBeTruthy();

    await userEvent.click(screen.getByRole("button", { name: /Thanh toán/ }));
    await waitFor(() => expect(calls()).toHaveLength(2));
    expect(bodyOf(1).idempotency_key).toBe(bodyOf(0).idempotency_key);

    fetchMock.mockResolvedValue(json(donation(), 201));
    await userEvent.click(screen.getByRole("button", { name: "500.000 đ" }));
    await userEvent.click(screen.getByRole("button", { name: /Thanh toán/ }));
    await waitFor(() => expect(calls()).toHaveLength(3));
    expect(bodyOf(2).idempotency_key).not.toBe(bodyOf(0).idempotency_key);
  });

  it("số tiền sai → báo dưới ô, không gọi API", async () => {
    renderUI(<DonateForm campaign={campaign} />);
    const input = screen.getByLabelText(/Hoặc nhập số khác/);
    await userEvent.clear(input);
    await userEvent.type(input, "5000");
    await userEvent.click(screen.getByRole("button", { name: /Thanh toán/ }));

    expect(screen.getByText("Tối thiểu 10.000 đ")).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("chiến dịch vừa đóng (409) → hiện thông báo của backend", async () => {
    fetchMock.mockResolvedValue(apiError(409, "campaign_not_accepting", "Chiến dịch không nhận quyên góp"));
    renderUI(<DonateForm campaign={campaign} />);
    await userEvent.click(screen.getByRole("button", { name: /Thanh toán/ }));
    expect(await screen.findByText("Chiến dịch không nhận quyên góp")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Thanh toán/ }).hasAttribute("disabled")).toBe(false);
  });
});

describe("DonationResult (S-D02)", () => {
  it("pending → tự hỏi lại → thành công", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    fetchMock
      .mockResolvedValueOnce(json(donation()))
      .mockResolvedValue(json(donation({ status: "confirmed", payment_url: null, confirmed_at: "2027-01-01T00:01:00Z" })));
    renderUI(<DonationResult id={9} />);

    expect(await screen.findByText("Đang xử lý thanh toán")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Tiếp tục thanh toán" }).getAttribute("href"))
      .toBe("http://localhost:8000/api/v1/sandbox/pay/abc");

    await act(() => vi.advanceTimersByTimeAsync(POLL_MS));
    expect(await screen.findByText("Quyên góp thành công!")).toBeTruthy();
    expect(screen.getByText("100.000 đ")).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("thất bại → nút Thử lại về form quyên góp", async () => {
    fetchMock.mockResolvedValue(json(donation({ status: "failed", payment_url: null, failed_at: "2027-01-01T00:01:00Z" })));
    renderUI(<DonationResult id={9} />);
    expect(await screen.findByText("Thanh toán thất bại")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Thử lại" }).getAttribute("href")).toBe("/campaigns/3/donate");
  });

  it("giao dịch của người khác → 404", async () => {
    fetchMock.mockResolvedValue(apiError(404, "not_found", "Không tìm thấy giao dịch"));
    renderUI(<DonationResult id={9} />);
    expect(await screen.findByText("Không tìm thấy giao dịch")).toBeTruthy();
  });
});

describe("PledgeForm (S-D06)", () => {
  it("cam kết → hiện hướng dẫn gửi hàng", async () => {
    fetchMock.mockResolvedValue(json(pledge({ item_id: 12, item_name: "Gạo", item_unit: "kg", quantity: 20 }), 201));
    renderUI(<PledgeForm campaign={campaign} initialItemId={12} />);

    expect((screen.getByLabelText(/Hiện vật/) as HTMLSelectElement).value).toBe("12");
    const qty = screen.getByLabelText(/Số lượng/);
    await userEvent.clear(qty);
    await userEvent.type(qty, "20");
    await userEvent.click(screen.getByLabelText(/Gửi bưu điện/));
    await userEvent.type(screen.getByLabelText(/Ghi chú/), "Gạo ST25");
    await userEvent.click(screen.getByRole("button", { name: "Cam kết" }));

    expect(await screen.findByText("Đã ghi nhận cam kết #5")).toBeTruthy();
    expect(screen.getByText(/báo mã #5/)).toBeTruthy();
    expect(bodyOf(0)).toEqual({
      campaign_id: 3, item_id: 12, quantity: 20, delivery_method: "post", expected_date: today, note: "Gạo ST25",
    });
  });

  it("số lượng không hợp lệ (UC07-E1) → không gửi", async () => {
    renderUI(<PledgeForm campaign={campaign} />);
    const qty = screen.getByLabelText(/Số lượng/);
    await userEvent.clear(qty);
    await userEvent.type(qty, "0");
    await userEvent.click(screen.getByRole("button", { name: "Cam kết" }));
    expect(screen.getByText("Số lượng phải là số nguyên lớn hơn 0")).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("DonationHistory (S-D03)", () => {
  it("tab Tiền: trạng thái + link tiếp tục thanh toán khi còn pending", async () => {
    fetchMock.mockResolvedValue(json(page([
      { ...donation(), campaign_title: "Áo ấm cho em" },
      { ...donation({ id: 8, status: "confirmed", payment_url: null }), campaign_title: "Áo ấm cho em" },
    ])));
    renderUI(<DonationHistory />);

    const rows = await screen.findAllByRole("listitem");
    expect(within(rows[0]).getByText("Đang xử lý")).toBeTruthy();
    expect(within(rows[0]).getByRole("link", { name: "Tiếp tục thanh toán" })).toBeTruthy();
    expect(within(rows[1]).getByText("Thành công")).toBeTruthy();
    expect(within(rows[1]).queryByText("Tiếp tục thanh toán")).toBeNull();
  });

  it("tab Hiện vật: huỷ cam kết đang chờ", async () => {
    nav.search = "tab=in-kind";
    fetchMock.mockImplementation(async (input, init) => {
      if (init?.method === "POST") return json(pledge({ status: "cancelled" }));
      return json(page([pledge(), pledge({ id: 6, status: "received", received_quantity: 8, instructions: null })]));
    });
    renderUI(<DonationHistory />);

    expect(await screen.findByText(/báo mã #5/)).toBeTruthy();
    expect(screen.getByText("(thực nhận 8)")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Huỷ cam kết" })).toHaveLength(1); // chỉ cam kết còn chờ

    await userEvent.click(screen.getByRole("button", { name: "Huỷ cam kết" }));
    await userEvent.type(screen.getByLabelText(/Lý do huỷ/), "Đổi ý");
    await userEvent.click(screen.getByRole("button", { name: "Xác nhận huỷ" }));

    await waitFor(() => expect(calls()).toHaveLength(1));
    expect(String(calls()[0][0])).toMatch(/\/api\/v1\/in-kind\/5\/cancel$/);
    expect(bodyOf(0)).toEqual({ reason: "Đổi ý" });
    expect(await screen.findByText("Đã huỷ cam kết")).toBeTruthy();
  });
});

describe("AdminInKind (S-D07)", () => {
  function setup(items: AdminPledge[]) {
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (init?.method === "POST") return json(pledge({ status: "received", received_quantity: 8 }));
      if (url.includes("/campaigns")) return json(page([]));
      return json({ ...page(items) });
    });
    renderUI(<AdminInKind />);
  }

  it("chỉ hiện bước kế tiếp; tiếp nhận với số thực nhận khác số cam kết", async () => {
    setup([pledge(), pledge({ id: 6, status: "received", received_quantity: 10 }), pledge({ id: 7, status: "delivered", received_quantity: 10, has_delivery_proof: true })]);

    const cards = await screen.findAllByRole("listitem");
    expect(within(cards[0]).getByRole("button", { name: "Đã tiếp nhận" })).toBeTruthy();
    expect(within(cards[0]).queryByRole("button", { name: "Đã bàn giao" })).toBeNull();
    expect(within(cards[1]).getByRole("button", { name: "Đã bàn giao" })).toBeTruthy();
    expect(within(cards[2]).queryAllByRole("button").map((b) => b.textContent)).toEqual(["Tải minh chứng"]);

    await userEvent.click(within(cards[0]).getByRole("button", { name: "Đã tiếp nhận" }));
    const qty = within(cards[0]).getByLabelText(/Số lượng thực nhận/);
    await userEvent.clear(qty);
    await userEvent.type(qty, "8");
    await userEvent.click(within(cards[0]).getByRole("button", { name: "Xác nhận đã tiếp nhận" }));

    await waitFor(() => expect(calls()).toHaveLength(1));
    expect(String(calls()[0][0])).toMatch(/\/in-kind\/5\/receive$/);
    expect(bodyOf(0)).toEqual({ received_quantity: 8, note: null });
  });

  it("bàn giao bắt buộc minh chứng; gửi multipart", async () => {
    setup([pledge({ status: "received", received_quantity: 10 })]);
    await userEvent.click(await screen.findByRole("button", { name: "Đã bàn giao" }));
    await userEvent.click(screen.getByRole("button", { name: "Xác nhận đã bàn giao" }));
    expect(screen.getByText("Cần tải lên ảnh hoặc biên bản bàn giao")).toBeTruthy();
    expect(calls()).toHaveLength(0);

    const file = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], "ban-giao.png", { type: "image/png" });
    await userEvent.upload(screen.getByLabelText(/Minh chứng bàn giao/), file);
    await userEvent.click(screen.getByRole("button", { name: "Xác nhận đã bàn giao" }));

    await waitFor(() => expect(calls()).toHaveLength(1));
    const form = calls()[0][1]!.body as FormData;
    expect((form.get("file") as File).name).toBe("ban-giao.png");
  });

  it("chỉ cam kết quá hạn mới có nút huỷ; lý do bắt buộc", async () => {
    setup([pledge({ is_overdue: true })]);
    await userEvent.click(await screen.findByRole("button", { name: "Huỷ (quá hạn)" }));
    await userEvent.click(screen.getByRole("button", { name: "Huỷ cam kết" }));
    expect(screen.getByText("Vui lòng nhập lý do huỷ")).toBeTruthy();
    expect(calls()).toHaveLength(0);
  });

  it("lọc Quá hạn → gửi overdue=true", async () => {
    setup([]);
    await userEvent.selectOptions(await screen.findByLabelText("Trạng thái"), "overdue");
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([u]) => String(u).includes("/in-kind?") && String(u).includes("overdue=true"))).toBe(true),
    );
  });
});
