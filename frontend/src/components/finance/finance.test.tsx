import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  financeQueryString,
  parseFinanceFilter,
  validateRange,
  type CampaignFinance,
  type FinanceSummary,
  type LedgerEntry,
} from "@/lib/api/finance";
import { FinanceReport } from "./FinanceReport";

const nav = vi.hoisted(() => ({ push: vi.fn(), search: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, replace: nav.push }),
  usePathname: () => "/finance",
  useSearchParams: () => new URLSearchParams(nav.search),
}));

const fetchMock = vi.fn<typeof fetch>();

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const HOA = { id: 2, title: "Viện phí chạy thận cho chị Hoa", status: "published" as const,
  goal_amount: 60_000_000, raised_amount: 7_500_000, progress_percent: 12.5 };

const SUMMARY: FinanceSummary = {
  total_income: 7_500_000, total_expense: 5_550_000, balance: 1_950_000, income_count: 3, expense_count: 2,
  campaign: null, date_from: null, date_to: null,
};

const ROWS: LedgerEntry[] = [
  { type: "expense", ref: "CHI-2", date: "2027-01-17", campaign_id: 2, campaign_title: HOA.title,
    description: "Thuốc điều trị tháng này", amount: 1_350_000, category: "y-te",
    payee: "Nhà thuốc Long Châu", receipt_url: null },
  { type: "income", ref: "GD-9", date: "2027-01-12", campaign_id: 2, campaign_title: HOA.title,
    description: "Quyên góp ẩn danh", amount: 2_000_000, category: null, payee: null, receipt_url: null },
  { type: "expense", ref: "CHI-1", date: "2027-01-10", campaign_id: 2, campaign_title: HOA.title,
    description: "Chi phí chạy thận 12 buổi", amount: 4_200_000, category: "y-te",
    payee: "Bệnh viện Trung ương Huế", receipt_url: "/api/v1/finance/expenses/1/receipt" },
];

const CAMPAIGNS: CampaignFinance[] = [
  { ...SUMMARY, campaign: HOA },
  { total_income: 0, total_expense: 0, balance: 0, income_count: 0, expense_count: 0,
    campaign: { ...HOA, id: 5, title: "Tiếp sức đến trường", raised_amount: 0, progress_percent: 0 } },
];

function page<T>(items: T[], total = items.length) {
  return { items, total, page: 1, page_size: 20, total_pages: Math.max(1, Math.ceil(total / 20)) };
}

function routes(overrides: Partial<Record<"summary" | "ledger" | "campaigns", () => Response>> = {}) {
  fetchMock.mockImplementation(async (input) => {
    const path = new URL(String(input)).pathname;
    if (path.endsWith("/summary")) return overrides.summary?.() ?? json(SUMMARY);
    if (path.endsWith("/ledger")) return overrides.ledger?.() ?? json(page(ROWS));
    return overrides.campaigns?.() ?? json(page(CAMPAIGNS));
  });
}

function lastQuery(endsWith: string): URLSearchParams {
  const call = fetchMock.mock.calls.map((c) => new URL(String(c[0]))).filter((u) => u.pathname.endsWith(endsWith)).at(-1);
  return call!.searchParams;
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
  it("đọc/ghi và bỏ giá trị sai", () => {
    const f = parseFinanceFilter(new URLSearchParams("campaign=2&from=2027-01-01&to=bad&type=x&page=3"));
    expect(f).toEqual({ campaign: 2, from: "2027-01-01", to: "", type: "", page: 3 });
    expect(financeQueryString(f)).toBe("campaign=2&from=2027-01-01&page=3");
    expect(financeQueryString({ page: 1 })).toBe("");
  });

  it("kiểm tra khoảng ngày", () => {
    expect(validateRange("2027-01-10", "2027-01-01")).toMatch(/trước hoặc bằng/);
    expect(validateRange("2027-01-01", "2027-01-01")).toBeNull();
    expect(validateRange("", "2027-01-01")).toBeNull();
  });
});

describe("Báo cáo tài chính công khai (D05)", () => {
  it("hiện tổng thu/chi/số dư, danh sách thu chi và tiến độ theo chiến dịch", async () => {
    routes();
    render(<FinanceReport />);

    const stats = await screen.findByRole("region", { name: "Số liệu tổng" });
    expect(within(stats).getByText("7.500.000 đ")).toBeTruthy();
    expect(within(stats).getByText("5.550.000 đ")).toBeTruthy();
    expect(within(stats).getByText("1.950.000 đ")).toBeTruthy();
    expect(within(stats).getByText("3 khoản quyên góp")).toBeTruthy();

    const table = await screen.findByRole("table");
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(3);
    expect(within(rows[0]).getByText("Chi")).toBeTruthy();
    expect(within(rows[0]).getByText("−1.350.000 đ")).toBeTruthy();
    expect(within(rows[0]).getByText("Không công khai")).toBeTruthy();
    expect(within(rows[1]).getByText("+2.000.000 đ")).toBeTruthy();
    expect(within(rows[1]).getByText("GD-9")).toBeTruthy();
    // Chứng từ công khai → link tải trực tiếp từ API
    const receipt = within(rows[2]).getByRole("link", { name: "Xem chứng từ CHI-1" });
    expect(receipt.getAttribute("href")).toMatch(/\/api\/v1\/finance\/expenses\/1\/receipt$/);
    expect(within(rows[2]).getByText(/Bệnh viện Trung ương Huế/)).toBeTruthy();

    // Dạng thẻ cho điện thoại: cùng dữ liệu, số tiền + chứng từ trong mỗi thẻ
    const cards = within(screen.getByRole("list", { name: "Danh sách thu chi" })).getAllByRole("listitem");
    expect(cards).toHaveLength(3);
    expect(within(cards[0]).getByText("−1.350.000 đ")).toBeTruthy();
    expect(within(cards[0]).getByText("Không công khai")).toBeTruthy();
    expect(within(cards[2]).getByRole("link", { name: "Xem chứng từ CHI-1" })).toBeTruthy();

    expect(await screen.findByRole("button", { name: "Xem thu chi: Tiếp sức đến trường" })).toBeTruthy();
    expect(screen.getAllByRole("progressbar").length).toBeGreaterThanOrEqual(2);
  });

  it("áp dụng bộ lọc → đổi URL; chọn chiến dịch từ danh sách tiến độ", async () => {
    routes();
    render(<FinanceReport />);
    await screen.findByRole("table");

    await userEvent.selectOptions(screen.getByLabelText("Chiến dịch"), "2");
    await userEvent.type(screen.getByLabelText("Từ ngày"), "2027-01-01");
    await userEvent.selectOptions(screen.getByLabelText("Loại"), "expense");
    expect(nav.push).not.toHaveBeenCalled(); // chưa bấm Áp dụng
    await userEvent.click(screen.getByRole("button", { name: "Áp dụng bộ lọc" }));
    expect(nav.push).toHaveBeenLastCalledWith("/finance?campaign=2&from=2027-01-01&type=expense", { scroll: true });

    await userEvent.click(screen.getByRole("button", { name: "Xem thu chi: Tiếp sức đến trường" }));
    expect(nav.push).toHaveBeenLastCalledWith("/finance?campaign=5", { scroll: true });
  });

  it("khoảng ngày sai → báo lỗi, không đổi URL", async () => {
    routes();
    render(<FinanceReport />);
    await screen.findByRole("table");
    await userEvent.type(screen.getByLabelText("Từ ngày"), "2027-02-01");
    await userEvent.type(screen.getByLabelText("Đến ngày"), "2027-01-01");
    await userEvent.click(screen.getByRole("button", { name: "Áp dụng bộ lọc" }));
    expect(screen.getByRole("alert").textContent).toMatch(/trước hoặc bằng/);
    expect(nav.push).not.toHaveBeenCalled();
  });

  it("đọc bộ lọc từ URL → gọi API đúng tham số, hiện tiến độ chiến dịch đang lọc", async () => {
    nav.search = "campaign=2&from=2027-01-01&to=2027-01-31&type=income&page=2";
    routes({ summary: () => json({ ...SUMMARY, campaign: HOA, date_from: "2027-01-01", date_to: "2027-01-31" }) });
    render(<FinanceReport />);

    expect(await screen.findByText(HOA.title, { selector: "strong" })).toBeTruthy();
    expect(screen.getByText(/01\/01\/2027 – 31\/01\/2027/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Xem chiến dịch →" }).getAttribute("href")).toBe("/campaigns/2");

    const ledger = lastQuery("/ledger");
    expect(Object.fromEntries(ledger)).toMatchObject({
      campaign_id: "2", from: "2027-01-01", to: "2027-01-31", type: "income", page: "2",
    });
    // Tổng hợp không lọc theo loại / trang
    const summary = lastQuery("/summary");
    expect(summary.get("type")).toBeNull();
    expect(summary.get("campaign_id")).toBe("2");
    expect(screen.getByRole("button", { name: "Xoá bộ lọc" })).toBeTruthy();
  });

  it("chưa có dữ liệu → trạng thái rỗng", async () => {
    routes({ ledger: () => json(page([])), campaigns: () => json(page([])) });
    render(<FinanceReport />);
    expect(await screen.findByText("Chưa có khoản thu chi nào")).toBeTruthy();
    expect(await screen.findByText("Chưa có chiến dịch công khai")).toBeTruthy();
  });

  it("lỗi API → báo lỗi + Thử lại, phần khác vẫn hiện", async () => {
    routes({ ledger: () => json({ error: { code: "internal_error", message: "Đã có lỗi xảy ra" } }, 500) });
    render(<FinanceReport />);
    expect(await screen.findByText("Không tải được danh sách thu chi")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Thử lại" })).toBeTruthy();
    expect(await screen.findByRole("region", { name: "Số liệu tổng" })).toBeTruthy();
  });
});
