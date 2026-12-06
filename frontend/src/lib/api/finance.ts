/**
 * API thu chi công khai (D04) – kiểu dữ liệu, hàm gọi, đọc/ghi bộ lọc trên URL.
 * Xem backend/README.md mục "Thu chi công khai (D04)".
 */

import { api } from "@/lib/api/client";
import type { CampaignStatus } from "@/lib/api/campaigns";
import type { Page } from "@/lib/api/types";

export type EntryType = "income" | "expense";

export interface CampaignBrief {
  id: number;
  title: string;
  status: CampaignStatus;
  goal_amount: number;
  /** Chỉ tiền đã xác nhận */
  raised_amount: number;
  progress_percent: number;
}

export interface FinanceTotals {
  /** Chỉ giao dịch đã xác nhận (pending/failed không tính) */
  total_income: number;
  /** Khoản chi đã ghi nhận (không tính khoản đã huỷ) */
  total_expense: number;
  balance: number;
  income_count: number;
  expense_count: number;
}

export interface FinanceSummary extends FinanceTotals {
  campaign: CampaignBrief | null;
  date_from: string | null;
  date_to: string | null;
}

export interface CampaignFinance extends FinanceTotals {
  campaign: CampaignBrief;
}

export interface LedgerEntry {
  type: EntryType;
  /** Mã đối soát: GD-<id> (thu) / CHI-<id> (chi) */
  ref: string;
  /** YYYY-MM-DD, giờ Việt Nam */
  date: string;
  campaign_id: number;
  campaign_title: string;
  description: string;
  amount: number;
  category: string | null;
  payee: string | null;
  /** Chỉ có khi chứng từ được phép công khai */
  receipt_url: string | null;
}

export interface FinanceFilter {
  campaign: number | null;
  from: string;
  to: string;
  type: EntryType | "";
  page: number;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Đọc bộ lọc từ URL; giá trị sai bị bỏ qua (về mặc định) */
export function parseFinanceFilter(params: URLSearchParams): FinanceFilter {
  const campaign = Number(params.get("campaign"));
  const page = Number(params.get("page"));
  const type = params.get("type");
  const from = params.get("from") ?? "";
  const to = params.get("to") ?? "";
  return {
    campaign: Number.isInteger(campaign) && campaign > 0 ? campaign : null,
    from: DATE.test(from) ? from : "",
    to: DATE.test(to) ? to : "",
    type: type === "income" || type === "expense" ? type : "",
    page: Number.isInteger(page) && page >= 1 ? page : 1,
  };
}

export function financeQueryString(f: Partial<FinanceFilter>): string {
  const params = new URLSearchParams();
  if (f.campaign) params.set("campaign", String(f.campaign));
  if (f.from) params.set("from", f.from);
  if (f.to) params.set("to", f.to);
  if (f.type) params.set("type", f.type);
  if (f.page && f.page > 1) params.set("page", String(f.page));
  return params.toString();
}

/** Lỗi khoảng ngày (kiểm tra trước khi gọi API) */
export function validateRange(from: string, to: string): string | null {
  return from && to && from > to ? "Ngày bắt đầu phải trước hoặc bằng ngày kết thúc" : null;
}

export const LEDGER_PAGE_SIZE = 20;

export const financeApi = {
  summary: (f: Pick<FinanceFilter, "campaign" | "from" | "to">, signal?: AbortSignal) =>
    api.get<FinanceSummary>("/api/v1/finance/summary", {
      query: { campaign_id: f.campaign, from: f.from, to: f.to },
      signal,
      auth: false,
    }),
  campaigns: (signal?: AbortSignal) =>
    api.get<Page<CampaignFinance>>("/api/v1/finance/campaigns", {
      query: { page_size: 100 },
      signal,
      auth: false,
    }),
  ledger: (f: FinanceFilter, signal?: AbortSignal) =>
    api.get<Page<LedgerEntry>>("/api/v1/finance/ledger", {
      query: {
        campaign_id: f.campaign, from: f.from, to: f.to, type: f.type,
        page: f.page, page_size: LEDGER_PAGE_SIZE,
      },
      signal,
      auth: false,
    }),
};

// --- Admin: khoản chi (D06) ------------------------------------------------------------------

export type ExpenseStatus = "recorded" | "voided";

export interface Expense {
  id: number;
  /** CHI-<id> – trùng mã trên báo cáo công khai */
  ref: string;
  campaign_id: number;
  campaign_title: string | null;
  amount: number;
  spent_on: string;
  description: string;
  category: string | null;
  payee: string | null;
  receipt_name: string;
  receipt_public: boolean;
  receipt_url: string;
  status: ExpenseStatus;
  created_by: number;
  created_by_name: string | null;
  created_at: string;
  voided_at: string | null;
  voided_by: number | null;
  void_reason: string | null;
}

export interface ExpenseInput {
  campaign_id: number;
  amount: number;
  spent_on: string;
  description: string;
  category: string;
  payee: string;
  receipt_public: boolean;
  file: File;
}

export interface ExpenseQuery {
  campaign_id?: number;
  status?: ExpenseStatus;
  page?: number;
  page_size?: number;
}

export const RECEIPT_ACCEPT = "image/jpeg,image/png,application/pdf";
export const MAX_RECEIPT_BYTES = 5 * 1024 * 1024;

export const expensesApi = {
  list: (q: ExpenseQuery, signal?: AbortSignal) =>
    api.get<Page<Expense>>("/api/v1/finance/expenses", { query: { ...q }, signal }),
  create: (v: ExpenseInput) => {
    const form = new FormData();
    form.set("campaign_id", String(v.campaign_id));
    form.set("amount", String(v.amount));
    form.set("spent_on", v.spent_on);
    form.set("description", v.description);
    if (v.category) form.set("category", v.category);
    if (v.payee) form.set("payee", v.payee);
    form.set("receipt_public", String(v.receipt_public));
    form.set("file", v.file);
    return api.post<Expense>("/api/v1/finance/expenses", form);
  },
  void: (id: number, reason: string) =>
    api.post<Expense>(`/api/v1/finance/expenses/${id}/void`, { reason }),
  setReceiptPublic: (id: number, value: boolean) =>
    api.put<Expense>(`/api/v1/finance/expenses/${id}/receipt-visibility`, { public: value }),
  /** Admin tải mọi chứng từ (kèm token) */
  receipt: (id: number) => api.get<Blob>(`/api/v1/finance/expenses/${id}/receipt`),
};
