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
