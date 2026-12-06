import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ToastProvider } from "@/components/ui";
import {
  parseReviewFilter,
  reviewQueryString,
  type ReviewDetail,
  type ReviewItem,
} from "@/lib/api/verification";
import { AdminVerification } from "./AdminVerification";

const nav = vi.hoisted(() => ({ push: vi.fn(), search: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, replace: nav.push }),
  usePathname: () => "/admin/verification",
  useSearchParams: () => new URLSearchParams(nav.search),
}));

const fetchMock = vi.fn<typeof fetch>();
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const ITEM: ReviewItem = {
  id: 7, owner_id: 3, full_name: "Đỗ Văn Nam", status: "submitted", submitted_at: "2027-01-10T03:00:00Z",
  created_at: "2027-01-09T03:00:00Z", updated_at: "2027-01-10T03:00:00Z",
};

function detail(over: Partial<ReviewDetail> = {}): ReviewDetail {
  return {
    ...ITEM, phone: "0901000007", address: "Quận 8, TP. HCM", situation: "Điều trị ung thư đợt 2.",
    support_needs: "Chi phí điều trị.", review_note: null,
    documents: [{ id: 3, original_name: "benh-an.pdf", content_type: "application/pdf", size_bytes: 4096, created_at: "2027-01-10T03:00:00Z" }],
    decisions: [], ...over,
  };
}

type Handler = (url: URL, init?: RequestInit) => Response | Promise<Response>;
function routes(handlers: Record<string, Handler> = {}) {
  fetchMock.mockImplementation(async (input, init) => {
    const url = new URL(String(input));
    const key = `${init?.method ?? "GET"} ${url.pathname}`;
    if (handlers[key]) return handlers[key](url, init);
    if (key === "GET /api/v1/verification/profiles") return json({ items: [ITEM], total: 1, page: 1, page_size: 10, total_pages: 1 });
    if (key === "GET /api/v1/verification/profiles/7") return json(detail());
    return json({ error: { code: "not_found", message: "Không có" } }, 404);
  });
}
function calls(method: string, path: string) {
  return fetchMock.mock.calls.filter(([u, i]) => (i?.method ?? "GET") === method && new URL(String(u)).pathname === path);
}
function renderPage() {
  return render(<ToastProvider><AdminVerification /></ToastProvider>);
}

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
  nav.push.mockReset();
  nav.search = "";
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("bộ lọc trên URL", () => {
  it("mặc định Chờ xác minh; ?status= là mọi trạng thái", () => {
    expect(parseReviewFilter(new URLSearchParams(""))).toEqual({ status: "submitted", q: "", page: 1, id: null });
    const all = parseReviewFilter(new URLSearchParams("status=&q=Nam&page=2&id=7"));
    expect(all).toEqual({ status: "", q: "Nam", page: 2, id: 7 });
    expect(reviewQueryString(all)).toBe("status=&q=Nam&page=2&id=7");
    expect(reviewQueryString({ status: "submitted", q: "", page: 1, id: null })).toBe("");
    expect(parseReviewFilter(new URLSearchParams("status=draft")).status).toBe("submitted"); // Admin không xem nháp
  });
});

describe("Admin xác minh hồ sơ (C04, WF05)", () => {
  it("danh sách mặc định lọc Chờ xác minh; chọn hồ sơ → đổi URL", async () => {
    routes();
    renderPage();
    const link = await screen.findByRole("link", { name: /#7 – Đỗ Văn Nam/ });
    expect(new URL(String(calls("GET", "/api/v1/verification/profiles")[0][0])).searchParams.get("status")).toBe("submitted");
    expect(link.getAttribute("href")).toBe("/admin/verification?id=7");
    expect(screen.getByText("Chọn một hồ sơ để xem chi tiết")).toBeTruthy();

    await userEvent.selectOptions(screen.getByLabelText("Lọc trạng thái"), "");
    expect(nav.push).toHaveBeenLastCalledWith("/admin/verification?status=", { scroll: false });
    await userEvent.type(screen.getByLabelText("Tìm theo mã hồ sơ hoặc họ tên"), "Nam");
    await userEvent.click(screen.getByRole("button", { name: "Tìm" }));
    expect(nav.push).toHaveBeenLastCalledWith("/admin/verification?q=Nam", { scroll: false });
  });

  it("chi tiết hồ sơ: thông tin riêng tư + minh chứng cho Admin", async () => {
    nav.search = "id=7";
    routes();
    renderPage();
    const panel = screen.getByRole("region", { name: "Chi tiết hồ sơ" });
    expect(await within(panel).findByText("0901000007")).toBeTruthy();
    expect(within(panel).getByText("Quận 8, TP. HCM")).toBeTruthy();
    expect(within(panel).getByRole("button", { name: "Tải benh-an.pdf" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /#7 – Đỗ Văn Nam/ }).getAttribute("aria-current")).toBe("true");
  });

  it("phê duyệt: bước xác nhận → gửi quyết định → tải lại", async () => {
    nav.search = "id=7";
    let sent: unknown;
    routes({
      "POST /api/v1/verification/profiles/7/decision": (_u, init) => {
        sent = JSON.parse(String(init?.body));
        return json({ id: 1, profile_id: 7, admin_id: 1, decision: "approve", from_status: "submitted",
          to_status: "approved", note: null, created_at: "2027-01-11T03:00:00Z" });
      },
    });
    renderPage();
    await screen.findByText("0901000007");
    await userEvent.click(screen.getByRole("button", { name: "Phê duyệt" }));
    expect(screen.getByText("Xác nhận: phê duyệt hồ sơ #7?")).toBeTruthy();
    expect(calls("POST", "/api/v1/verification/profiles/7/decision")).toHaveLength(0);
    await userEvent.click(screen.getByRole("button", { name: "Xác nhận" }));

    expect(await screen.findByText("Đã phê duyệt hồ sơ #7")).toBeTruthy();
    expect(sent).toEqual({ decision: "approve", note: null });
    await waitFor(() => expect(calls("GET", "/api/v1/verification/profiles/7").length).toBeGreaterThan(1));
  });

  it("từ chối / yêu cầu bổ sung bắt buộc lý do", async () => {
    nav.search = "id=7";
    let sent: unknown;
    routes({
      "POST /api/v1/verification/profiles/7/decision": (_u, init) => {
        sent = JSON.parse(String(init?.body));
        return json({ id: 2, profile_id: 7, admin_id: 1, decision: "reject", from_status: "submitted",
          to_status: "rejected", note: "Thiếu giấy tờ", created_at: "2027-01-11T03:00:00Z" });
      },
    });
    renderPage();
    await screen.findByText("0901000007");
    await userEvent.click(screen.getByRole("button", { name: "Từ chối hồ sơ" }));
    expect(screen.getByText("Phải ghi lý do khi từ chối hoặc yêu cầu bổ sung")).toBeTruthy();
    expect(screen.queryByText(/Xác nhận:/)).toBeNull();

    await userEvent.type(screen.getByLabelText("Lý do / ghi chú xử lý"), "Thiếu giấy tờ");
    await userEvent.click(screen.getByRole("button", { name: "Từ chối hồ sơ" }));
    expect(screen.getByText(/Hồ sơ bị từ chối không gửi lại được/)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Xác nhận" }));
    expect(await screen.findByText("Đã từ chối hồ sơ #7")).toBeTruthy();
    expect(sent).toEqual({ decision: "reject", note: "Thiếu giấy tờ" });
  });

  it("Admin khác đã xử lý (409) → báo và tải lại hồ sơ", async () => {
    nav.search = "id=7";
    let n = 0;
    routes({
      "GET /api/v1/verification/profiles/7": () => json(detail(++n > 1 ? { status: "approved" } : {})),
      "POST /api/v1/verification/profiles/7/decision": () => json({ error: { code: "profile_status_changed",
        message: "Hồ sơ đã được xử lý, vui lòng tải lại" } }, 409),
    });
    renderPage();
    await screen.findByText("0901000007");
    await userEvent.click(screen.getByRole("button", { name: "Phê duyệt" }));
    await userEvent.click(screen.getByRole("button", { name: "Xác nhận" }));
    expect(await screen.findByText("Hồ sơ đã được xử lý, vui lòng tải lại")).toBeTruthy();
    expect(await screen.findByText("Đã có quyết định")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Phê duyệt" })).toBeNull();
  });

  it("hồ sơ đã duyệt: không còn nút quyết định, có lối tạo chiến dịch + lịch sử", async () => {
    nav.search = "id=7&status=approved";
    routes({
      "GET /api/v1/verification/profiles/7": () => json(detail({ status: "approved", decisions: [
        { id: 1, profile_id: 7, admin_id: 1, decision: "request_info", from_status: "submitted", to_status: "need_more_info",
          note: "Bổ sung bệnh án", created_at: "2027-01-10T05:00:00Z" },
        { id: 2, profile_id: 7, admin_id: 1, decision: "approve", from_status: "submitted", to_status: "approved",
          note: null, created_at: "2027-01-11T05:00:00Z" },
      ] })),
    });
    renderPage();
    expect((await screen.findByRole("link", { name: "Tạo chiến dịch" })).getAttribute("href"))
      .toBe("/admin/campaigns/new?profile=7");
    expect(screen.queryByRole("button", { name: "Phê duyệt" })).toBeNull();
    expect(screen.getByText("Lịch sử xác minh")).toBeTruthy();
    expect(screen.getByText("Bổ sung bệnh án")).toBeTruthy();
  });

  it("trống / lỗi danh sách", async () => {
    routes({ "GET /api/v1/verification/profiles": () => json({ items: [], total: 0, page: 1, page_size: 10, total_pages: 0 }) });
    renderPage();
    expect(await screen.findByText("Chưa có hồ sơ nào chờ xác minh.")).toBeTruthy();
    cleanup();
    routes({ "GET /api/v1/verification/profiles": () => json({ error: { code: "internal_error", message: "Lỗi" } }, 500) });
    renderPage();
    expect(await screen.findByText("Không tải được danh sách hồ sơ")).toBeTruthy();
  });
});
