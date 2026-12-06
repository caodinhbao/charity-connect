import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ToastProvider } from "@/components/ui";
import type { CampaignFinance, Expense } from "@/lib/api/finance";
import { EMPTY_EXPENSE, validateExpense } from "@/lib/expenseForm";
import { AdminExpenses } from "./AdminExpenses";

const fetchMock = vi.fn<typeof fetch>();

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}
function page<T>(items: T[]) {
  return { items, total: items.length, page: 1, page_size: 20, total_pages: 1 };
}

const HOA: CampaignFinance = {
  total_income: 7_500_000, total_expense: 5_550_000, balance: 1_950_000, income_count: 3, expense_count: 2,
  campaign: { id: 2, title: "Viện phí chạy thận cho chị Hoa", status: "published", goal_amount: 60_000_000,
              raised_amount: 7_500_000, progress_percent: 12.5 },
};

function expense(over: Partial<Expense> = {}): Expense {
  return {
    id: 7, ref: "CHI-7", campaign_id: 2, campaign_title: HOA.campaign.title, amount: 4_200_000,
    spent_on: "2027-01-10", description: "Chi phí chạy thận 12 buổi", category: "y-te",
    payee: "Bệnh viện Trung ương Huế", receipt_name: "hoa-don.pdf", receipt_public: true,
    receipt_url: "/api/v1/finance/expenses/7/receipt", status: "recorded", created_by: 1,
    created_by_name: "Quản trị viên", created_at: "2027-01-10T03:00:00Z", voided_at: null, voided_by: null,
    void_reason: null, ...over,
  };
}

type Handler = (url: URL, init?: RequestInit) => Response | Promise<Response>;

function routes(handlers: Record<string, Handler> = {}, items: Expense[] = [expense()]) {
  fetchMock.mockImplementation(async (input, init) => {
    const url = new URL(String(input));
    const key = `${init?.method ?? "GET"} ${url.pathname}`;
    if (handlers[key]) return handlers[key](url, init);
    if (url.pathname === "/api/v1/finance/campaigns") return json(page([HOA]));
    if (url.pathname === "/api/v1/finance/expenses") return json(page(items));
    if (url.pathname === "/api/v1/campaigns") return json(page([]));
    return json({}, 404);
  });
}

function calls(method: string, path: string) {
  return fetchMock.mock.calls.filter(([u, i]) => (i?.method ?? "GET") === method && new URL(String(u)).pathname === path);
}

function renderPage() {
  return render(<ToastProvider><AdminExpenses /></ToastProvider>);
}

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("validateExpense", () => {
  const pdf = new File(["%PDF"], "hd.pdf", { type: "application/pdf" });
  const ok = { ...EMPTY_EXPENSE, campaign_id: "2", amount: "1.500.000", spent_on: "2027-01-10",
               description: "Thuốc", file: pdf };

  it("hợp lệ", () => {
    expect(validateExpense(ok, "2027-01-20", 2_000_000)).toEqual({});
  });

  it("bắt lỗi từng ô", () => {
    const e = validateExpense({ ...EMPTY_EXPENSE, amount: "1,5", spent_on: "2027-02-01", description: " " }, "2027-01-20");
    expect(Object.keys(e).sort()).toEqual(["amount", "campaign_id", "description", "file", "spent_on"]);
    expect(e.spent_on).toMatch(/tương lai/);
  });

  it("vượt số dư, file sai loại / quá lớn", () => {
    expect(validateExpense(ok, "2027-01-20", 1_000_000).amount).toMatch(/Vượt số dư của chiến dịch \(1\.000\.000 đ\)/);
    const exe = new File(["MZ"], "x.exe", { type: "application/x-msdownload" });
    expect(validateExpense({ ...ok, file: exe }, "2027-01-20").file).toMatch(/JPG, PNG, PDF/);
    const big = new File([new Uint8Array(5 * 1024 * 1024 + 1)], "big.pdf", { type: "application/pdf" });
    expect(validateExpense({ ...ok, file: big }, "2027-01-20").file).toMatch(/5 MB/);
  });
});

describe("Admin quản lý khoản chi (D06)", () => {
  it("hiện danh sách khoản chi kèm trạng thái chứng từ", async () => {
    routes({}, [expense(), expense({ id: 8, ref: "CHI-8", status: "voided", void_reason: "Nhập sai",
                                     voided_at: "2027-01-11T03:00:00Z", receipt_public: false })]);
    renderPage();
    const items = await screen.findAllByRole("listitem");
    expect(within(items[0]).getByText("CHI-7")).toBeTruthy();
    expect(within(items[0]).getByText("Chứng từ công khai")).toBeTruthy();
    expect(within(items[0]).getByText("Đã ghi nhận")).toBeTruthy();
    // Khoản đã huỷ: có lý do, không còn nút huỷ / công khai
    expect(within(items[1]).getByText(/Lý do: Nhập sai/)).toBeTruthy();
    expect(within(items[1]).queryByRole("button", { name: "Huỷ khoản chi…" })).toBeNull();
    expect(within(items[1]).getByRole("button", { name: "Tải chứng từ" })).toBeTruthy();
  });

  it("ghi nhận: kiểm tra form → bước xác nhận → gửi multipart → tải lại", async () => {
    let body: FormData | undefined;
    routes({
      "POST /api/v1/finance/expenses": (_u, init) => {
        body = init?.body as FormData;
        return json(expense({ id: 9, ref: "CHI-9" }), 201);
      },
    });
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "+ Ghi nhận khoản chi" }));
    const form = screen.getByRole("form", { name: "Ghi nhận khoản chi" });

    // Thiếu dữ liệu → báo lỗi, chưa gửi
    await userEvent.click(within(form).getByRole("button", { name: "Ghi nhận" }));
    expect(within(form).getByText("Vui lòng chọn chiến dịch")).toBeTruthy();
    expect(within(form).getByText(/Cần tải lên chứng từ/)).toBeTruthy();

    await waitFor(() => expect(within(form).getAllByRole("option").length).toBeGreaterThan(1));
    await userEvent.selectOptions(within(form).getByLabelText(/Chiến dịch/), "2");
    expect(within(form).getByText(/Số dư hiện tại: 1\.950\.000 đ/)).toBeTruthy();
    await userEvent.type(within(form).getByLabelText(/Số tiền/), "1.350.000");
    await userEvent.type(within(form).getByLabelText(/Ngày chi/), "2026-11-15");
    await userEvent.type(within(form).getByLabelText(/Nội dung chi/), "Thuốc điều trị");
    await userEvent.type(within(form).getByLabelText(/Đơn vị nhận tiền/), "Nhà thuốc");
    await userEvent.upload(within(form).getByLabelText(/Chứng từ/),
      new File(["%PDF-1.4"], "hoa-don.pdf", { type: "application/pdf" }));
    await userEvent.click(within(form).getByRole("button", { name: "Ghi nhận" }));

    // Bước xác nhận: nhắc không sửa/xoá được; chứng từ mặc định không công khai
    expect(within(form).getByText(/không sửa, không xoá được/)).toBeTruthy();
    expect(within(form).getByText(/không công khai/)).toBeTruthy();
    expect(calls("POST", "/api/v1/finance/expenses")).toHaveLength(0);
    await userEvent.click(within(form).getByRole("button", { name: "Xác nhận ghi nhận" }));

    expect(await screen.findByText("Đã ghi nhận khoản chi CHI-9")).toBeTruthy();
    expect(body?.get("amount")).toBe("1350000");
    expect(body?.get("campaign_id")).toBe("2");
    expect(body?.get("receipt_public")).toBe("false");
    expect((body?.get("file") as File).name).toBe("hoa-don.pdf");
    expect(screen.queryByRole("form", { name: "Ghi nhận khoản chi" })).toBeNull();
    await waitFor(() => expect(calls("GET", "/api/v1/finance/expenses").length).toBeGreaterThan(1));
  });

  it("vượt số dư (backend) → lỗi dưới ô số tiền", async () => {
    routes({
      "POST /api/v1/finance/expenses": () => json({ error: {
        code: "insufficient_balance", message: "Khoản chi vượt số dư của chiến dịch", details: { balance: 100 },
      } }, 409),
    });
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "+ Ghi nhận khoản chi" }));
    const form = screen.getByRole("form", { name: "Ghi nhận khoản chi" });
    await waitFor(() => expect(within(form).getAllByRole("option").length).toBeGreaterThan(1));
    await userEvent.selectOptions(within(form).getByLabelText(/Chiến dịch/), "2");
    await userEvent.type(within(form).getByLabelText(/Số tiền/), "100000");
    await userEvent.type(within(form).getByLabelText(/Ngày chi/), "2026-01-15");
    await userEvent.type(within(form).getByLabelText(/Nội dung chi/), "Thuốc");
    await userEvent.upload(within(form).getByLabelText(/Chứng từ/), new File(["%PDF"], "a.pdf", { type: "application/pdf" }));
    await userEvent.click(within(form).getByRole("button", { name: "Ghi nhận" }));
    await userEvent.click(within(form).getByRole("button", { name: "Xác nhận ghi nhận" }));

    const amount = within(form).getByLabelText(/Số tiền/);
    await waitFor(() => expect(amount.getAttribute("aria-invalid")).toBe("true"));
    expect(within(form).getByText("Khoản chi vượt số dư của chiến dịch")).toBeTruthy();
    expect(within(form).getByRole("button", { name: "Ghi nhận" })).toBeTruthy(); // quay lại sửa được
  });

  it("huỷ khoản chi cần lý do; bật/tắt công khai chứng từ", async () => {
    routes({
      "POST /api/v1/finance/expenses/7/void": (_u, init) => {
        expect(JSON.parse(String(init?.body))).toEqual({ reason: "Nhập sai số tiền" });
        return json(expense({ status: "voided" }));
      },
      "PUT /api/v1/finance/expenses/7/receipt-visibility": (_u, init) => {
        expect(JSON.parse(String(init?.body))).toEqual({ public: false });
        return json(expense({ receipt_public: false }));
      },
    });
    renderPage();
    const card = (await screen.findAllByRole("listitem"))[0];

    await userEvent.click(within(card).getByRole("button", { name: "Ẩn chứng từ" }));
    expect(await screen.findByText("Đã ẩn chứng từ CHI-7")).toBeTruthy();

    await userEvent.click(within(card).getByRole("button", { name: "Huỷ khoản chi…" }));
    await userEvent.click(within(card).getByRole("button", { name: "Xác nhận huỷ" }));
    expect(within(card).getByText("Vui lòng nhập lý do huỷ")).toBeTruthy();
    await userEvent.type(within(card).getByLabelText(/Lý do huỷ CHI-7/), "Nhập sai số tiền");
    await userEvent.click(within(card).getByRole("button", { name: "Xác nhận huỷ" }));
    expect(await screen.findByText("Đã huỷ khoản chi CHI-7")).toBeTruthy();
  });

  it("lọc theo trạng thái gửi đúng tham số", async () => {
    routes();
    renderPage();
    await screen.findAllByRole("listitem");
    await userEvent.selectOptions(screen.getByLabelText("Trạng thái khoản chi"), "voided");
    await waitFor(() => {
      const last = calls("GET", "/api/v1/finance/expenses").at(-1)!;
      expect(new URL(String(last[0])).searchParams.get("status")).toBe("voided");
    });
  });

  it("lỗi tải danh sách → Thử lại", async () => {
    routes({ "GET /api/v1/finance/expenses": () => json({ error: { code: "internal_error", message: "Lỗi" } }, 500) });
    renderPage();
    expect(await screen.findByText("Không tải được danh sách khoản chi")).toBeTruthy();
  });
});
