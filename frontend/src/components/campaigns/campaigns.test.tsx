import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CampaignBrowser } from "@/components/campaigns/CampaignBrowser";
import { CampaignDetail } from "@/components/campaigns/CampaignDetail";
import {
  campaignQueryString,
  deadlineLabel,
  parseCampaignQuery,
  type Campaign,
} from "@/lib/api/campaigns";

const nav = vi.hoisted(() => ({ push: vi.fn(), search: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, replace: nav.push }),
  usePathname: () => "/campaigns",
  useSearchParams: () => new URLSearchParams(nav.search),
}));

const fetchMock = vi.fn<typeof fetch>();

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function campaign(over: Partial<Campaign> = {}): Campaign {
  return {
    id: 1,
    title: "Hỗ trợ viện phí cho mẹ chị B",
    description: "Dòng 1\nDòng 2",
    category: "y-te",
    region: "Huế",
    goal_amount: 10_000_000,
    raised_amount: 12_500_000,
    progress_percent: 125,
    start_date: "2027-01-01",
    end_date: "2027-02-01",
    days_left: 5,
    status: "published",
    is_accepting_donations: true,
    is_featured: false,
    cover_url: null,
    needed_items: [
      { id: 7, name: "Sữa", unit: "hộp", quantity: 20, pledged_quantity: 12, received_quantity: 8, remaining_quantity: 12 },
    ],
    published_at: "2027-01-01T00:00:00Z",
    closed_at: null,
    closed_reason: null,
    ...over,
  };
}

function page<T>(items: T[], total = items.length) {
  return { items, total, page: 1, page_size: 12, total_pages: Math.max(1, Math.ceil(total / 12)) };
}

/** Trả dữ liệu theo đường dẫn API */
function routeFetch(routes: Record<string, () => Response>) {
  fetchMock.mockImplementation(async (input) => {
    const url = new URL(String(input));
    const key = Object.keys(routes).find((k) => url.pathname.endsWith(k));
    return key ? routes[key]() : json({ error: { code: "not_found", message: "x", details: null } }, 404);
  });
}

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
  nav.push.mockReset();
  nav.search = "";
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("tham số URL", () => {
  it("đọc và bỏ giá trị lạ", () => {
    expect(parseCampaignQuery(new URLSearchParams("q=viện&status=draft&sort=x&page=-2"))).toEqual({
      q: "viện", category: "", region: "", status: "", sort: "newest", page: 1,
    });
  });

  it("ghi URL gọn: bỏ mặc định", () => {
    expect(campaignQueryString({ q: "  ", sort: "newest", page: 1 })).toBe("");
    expect(campaignQueryString({ q: "sữa", status: "closed", sort: "near_goal", page: 3 }))
      .toBe("q=s%E1%BB%AFa&status=closed&sort=near_goal&page=3");
  });

  it("nhãn hạn chót", () => {
    expect(deadlineLabel({ status: "published", days_left: 3 })).toBe("Còn 3 ngày");
    expect(deadlineLabel({ status: "published", days_left: 0 })).toBe("Hôm nay là ngày cuối");
    expect(deadlineLabel({ status: "closed", days_left: null })).toBe("Đã kết thúc");
  });
});

describe("CampaignBrowser (S-C02)", () => {
  it("gửi bộ lọc từ URL lên API và hiện thẻ chiến dịch", async () => {
    nav.search = "q=viện&region=Huế&sort=ending_soon&page=2";
    routeFetch({
      "/campaigns": () => json(page([campaign()], 13)),
      "/campaigns/filters": () => json({ categories: ["y-te"], regions: ["Huế"] }),
    });
    render(<CampaignBrowser />);

    expect(await screen.findByRole("link", { name: "Hỗ trợ viện phí cho mẹ chị B" })).toBeTruthy();
    expect(screen.getByText("125%", { exact: false })).toBeTruthy(); // > 100% vẫn hiện số thật
    expect(screen.getByText("13 chiến dịch")).toBeTruthy();

    const listCall = fetchMock.mock.calls.map(([u]) => new URL(String(u))).find((u) => u.pathname === "/api/v1/campaigns")!;
    expect(Object.fromEntries(listCall.searchParams)).toEqual({
      q: "viện", region: "Huế", sort: "ending_soon", page: "2", page_size: "12",
    });
  });

  it("đổi bộ lọc → cập nhật URL và về trang 1", async () => {
    nav.search = "page=3&sort=near_goal";
    routeFetch({
      "/campaigns": () => json(page([campaign()])),
      "/campaigns/filters": () => json({ categories: ["y-te", "giao-duc"], regions: [] }),
    });
    render(<CampaignBrowser />);
    await screen.findByRole("option", { name: "giao-duc" });

    await userEvent.selectOptions(screen.getByLabelText("Danh mục"), "giao-duc");
    expect(nav.push).toHaveBeenLastCalledWith("/campaigns?category=giao-duc&sort=near_goal", { scroll: false });

    await userEvent.type(screen.getByLabelText("Tìm theo tên chiến dịch"), "sữa");
    await userEvent.click(screen.getByRole("button", { name: "Tìm" }));
    expect(nav.push).toHaveBeenLastCalledWith("/campaigns?q=s%E1%BB%AFa&sort=near_goal", { scroll: false });
  });

  it("không có kết quả khi đang lọc → gợi ý bỏ lọc", async () => {
    nav.search = "q=khong-co";
    routeFetch({
      "/campaigns": () => json(page([])),
      "/campaigns/filters": () => json({ categories: [], regions: [] }),
    });
    render(<CampaignBrowser />);

    expect(await screen.findByText("Không có chiến dịch phù hợp")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Xoá bộ lọc" }));
    expect(nav.push).toHaveBeenLastCalledWith("/campaigns");
  });

  it("lỗi mạng → báo lỗi + Thử lại", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    render(<CampaignBrowser />);

    expect(await screen.findByText("Không tải được danh sách chiến dịch")).toBeTruthy();
    routeFetch({
      "/campaigns": () => json(page([campaign()])),
      "/campaigns/filters": () => json({ categories: [], regions: [] }),
    });
    await userEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    expect(await screen.findByRole("link", { name: "Hỗ trợ viện phí cho mẹ chị B" })).toBeTruthy();
  });
});

describe("CampaignDetail (S-C03)", () => {
  it("hiện số đã nhận, tiến độ, hiện vật (cam kết / đã nhận / còn thiếu), người ủng hộ", async () => {
    routeFetch({
      "/campaigns/1": () => json(campaign()),
      "/campaigns/1/donors": () =>
        json(page([{ name: "Ẩn danh", amount: 50_000, confirmed_at: "2027-01-05T03:00:00Z" }])),
    });
    render(<CampaignDetail id={1} />);

    expect(await screen.findByRole("heading", { name: "Hỗ trợ viện phí cho mẹ chị B" })).toBeTruthy();
    expect(screen.getAllByText("12.500.000 đ").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Còn 5 ngày").length).toBeGreaterThan(0);

    const item = screen.getByText("Sữa").closest("li")!;
    expect(within(item).getByText("Đã cam kết").nextSibling?.textContent).toBe("12 hộp");
    expect(within(item).getByText("Đã nhận").nextSibling?.textContent).toBe("8 hộp");
    expect(within(item).getByText("Còn thiếu").nextSibling?.textContent).toBe("12 hộp");

    expect(await screen.findByText("Ẩn danh")).toBeTruthy();
    expect(screen.getByText("50.000 đ")).toBeTruthy();
    const donate = screen.getAllByRole("link", { name: "Quyên góp tiền" })[0];
    expect(donate.getAttribute("href")).toBe("/campaigns/1/donate");
    expect(screen.getAllByRole("link", { name: "Quyên góp hiện vật" })[0].getAttribute("href")).toBe("/campaigns/1/pledge");
  });

  it("chiến dịch đã kết thúc → không có nút quyên góp, hiện lý do", async () => {
    routeFetch({
      "/campaigns/1": () =>
        json(campaign({ status: "closed", days_left: null, is_accepting_donations: false, closed_reason: "Đã đủ kinh phí" })),
      "/campaigns/1/donors": () => json(page([])),
    });
    render(<CampaignDetail id={1} />);

    expect((await screen.findAllByText(/Lý do: Đã đủ kinh phí/)).length).toBeGreaterThan(0);
    expect(screen.queryByRole("link", { name: "Quyên góp tiền" })).toBeNull();
    expect(await screen.findByText("Chưa có người ủng hộ")).toBeTruthy();
  });

  it("404 (không có / bản nháp) → trang không tìm thấy", async () => {
    routeFetch({});
    render(<CampaignDetail id={99} />);
    expect(await screen.findByText("Không tìm thấy chiến dịch")).toBeTruthy();
  });

  it("chiến dịch không nhận hiện vật", async () => {
    routeFetch({
      "/campaigns/1": () => json(campaign({ needed_items: [] })),
      "/campaigns/1/donors": () => json(page([])),
    });
    render(<CampaignDetail id={1} />);
    expect(await screen.findByText("Chiến dịch không nhận hiện vật")).toBeTruthy();
    await waitFor(() => expect(screen.getAllByRole("link", { name: "Quyên góp tiền" }).length).toBeGreaterThan(0));
    expect(screen.queryByRole("link", { name: "Quyên góp hiện vật" })).toBeNull();
  });
});
