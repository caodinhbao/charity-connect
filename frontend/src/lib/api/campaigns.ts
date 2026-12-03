/**
 * API chiến dịch (C05) + danh sách người ủng hộ (D01) – kiểu dữ liệu và hàm gọi.
 * Xem backend/README.md mục "Chiến dịch (C05)".
 */

import { api } from "@/lib/api/client";
import type { Page } from "@/lib/api/types";

export type CampaignStatus = "draft" | "published" | "closed";
export type CampaignSort = "newest" | "ending_soon" | "near_goal";

export interface NeededItem {
  id: number;
  name: string;
  unit: string;
  quantity: number;
  /** Đã cam kết (không tính cam kết huỷ) */
  pledged_quantity: number;
  /** Đã nhận thực tế (received + delivered) */
  received_quantity: number;
  /** Cần − đã nhận, không âm */
  remaining_quantity: number;
}

export interface Campaign {
  id: number;
  title: string;
  description: string;
  category: string | null;
  region: string | null;
  goal_amount: number;
  /** Chỉ tiền đã xác nhận (BR-C06) */
  raised_amount: number;
  /** Có thể > 100 (QĐ3b) */
  progress_percent: number;
  start_date: string;
  end_date: string;
  /** null khi đã kết thúc */
  days_left: number | null;
  /** Đã tính hết hạn → closed */
  status: CampaignStatus;
  is_accepting_donations: boolean;
  is_featured: boolean;
  cover_url: string | null;
  needed_items: NeededItem[];
  published_at: string | null;
  closed_at: string | null;
  closed_reason: string | null;
}

export interface CampaignQuery {
  q?: string;
  category?: string;
  region?: string;
  status?: CampaignStatus | "";
  sort?: CampaignSort;
  page?: number;
  page_size?: number;
  featured?: boolean;
}

export interface FilterOptions {
  categories: string[];
  regions: string[];
}

export interface Donor {
  /** Họ tên hoặc "Ẩn danh" */
  name: string;
  amount: number;
  confirmed_at: string;
}

export const SORT_OPTIONS: { value: CampaignSort; label: string }[] = [
  { value: "newest", label: "Mới nhất" },
  { value: "ending_soon", label: "Sắp hết hạn" },
  { value: "near_goal", label: "Gần đạt mục tiêu" },
];

export interface HomeStats {
  /** Tổng tiền đã xác nhận */
  total_raised: number;
  campaigns: number;
  active_campaigns: number;
  items_received: number;
}

export const campaignsApi = {
  stats: (signal?: AbortSignal) => api.get<HomeStats>("/api/v1/campaigns/stats", { signal, auth: false }),
  /** Tối đa 6: Admin đánh dấu nổi bật trước, rồi gần đạt mục tiêu */
  featured: (signal?: AbortSignal) => api.get<Campaign[]>("/api/v1/campaigns/featured", { signal, auth: false }),
  list: (query: CampaignQuery, signal?: AbortSignal) =>
    api.get<Page<Campaign>>("/api/v1/campaigns", { query: { ...query }, signal }),
  get: (id: number, signal?: AbortSignal) =>
    api.get<Campaign>(`/api/v1/campaigns/${id}`, { signal }),
  filters: (signal?: AbortSignal) =>
    api.get<FilterOptions>("/api/v1/campaigns/filters", { signal, auth: false }),
  donors: (id: number, page: number, signal?: AbortSignal) =>
    api.get<Page<Donor>>(`/api/v1/donations/campaigns/${id}/donors`, {
      query: { page, page_size: 10 },
      signal,
    }),
};

/** "Còn 5 ngày" / "Ngày cuối" / "Đã kết thúc" / "Bắt đầu 20/01/2027" */
export function deadlineLabel(c: Pick<Campaign, "days_left" | "status">): string {
  if (c.status === "closed" || c.days_left === null) return "Đã kết thúc";
  if (c.days_left === 0) return "Hôm nay là ngày cuối";
  return `Còn ${c.days_left} ngày`;
}

/** Đọc bộ lọc từ URL (?q=&category=&region=&status=&sort=&page=) – giá trị lạ bị bỏ */
export function parseCampaignQuery(params: URLSearchParams): Required<
  Pick<CampaignQuery, "q" | "category" | "region" | "status" | "sort" | "page">
> {
  const status = params.get("status");
  const sort = params.get("sort");
  const page = Number(params.get("page"));
  return {
    q: params.get("q")?.slice(0, 100) ?? "",
    category: params.get("category") ?? "",
    region: params.get("region") ?? "",
    status: status === "published" || status === "closed" ? status : "",
    sort: SORT_OPTIONS.some((o) => o.value === sort) ? (sort as CampaignSort) : "newest",
    page: Number.isInteger(page) && page >= 1 ? page : 1,
  };
}

/** Ngược lại: bỏ giá trị mặc định cho URL gọn */
export function campaignQueryString(q: Partial<ReturnType<typeof parseCampaignQuery>>): string {
  const params = new URLSearchParams();
  if (q.q?.trim()) params.set("q", q.q.trim());
  if (q.category) params.set("category", q.category);
  if (q.region) params.set("region", q.region);
  if (q.status) params.set("status", q.status);
  if (q.sort && q.sort !== "newest") params.set("sort", q.sort);
  if (q.page && q.page > 1) params.set("page", String(q.page));
  return params.toString();
}

// --- Admin (C07) -------------------------------------------------------------------

/** Admin nhận thêm các trường quản trị (GET khi đăng nhập Admin) */
export interface CampaignAdmin extends Campaign {
  profile_id: number;
  /** Trạng thái lưu trong DB (status ở trên đã tính hết hạn → closed) */
  stored_status: CampaignStatus;
  created_by: number;
  created_at: string;
  updated_at: string;
}

/** Hồ sơ đã duyệt chưa có chiến dịch đang mở (UC05 bước 2) */
export interface EligibleProfile {
  id: number;
  full_name: string | null;
  support_needs: string | null;
}

export interface NeededItemInput {
  name: string;
  unit: string;
  quantity: number;
}

export interface CampaignInput {
  title: string;
  description: string;
  goal_amount: number;
  category: string | null;
  region: string | null;
  start_date: string;
  end_date: string;
  needed_items: NeededItemInput[];
}

export const MAX_GOAL = 100_000_000_000;

export const adminCampaignsApi = {
  list: (query: CampaignQuery, signal?: AbortSignal) =>
    api.get<Page<CampaignAdmin>>("/api/v1/campaigns", { query: { ...query }, signal }),
  get: (id: number, signal?: AbortSignal) => api.get<CampaignAdmin>(`/api/v1/campaigns/${id}`, { signal }),
  eligibleProfiles: (signal?: AbortSignal) =>
    api.get<EligibleProfile[]>("/api/v1/campaigns/eligible-profiles", { signal }),
  create: (data: CampaignInput & { profile_id: number }) => api.post<CampaignAdmin>("/api/v1/campaigns", data),
  update: (id: number, data: Partial<CampaignInput> & { is_featured?: boolean }) =>
    api.patch<CampaignAdmin>(`/api/v1/campaigns/${id}`, data),
  publish: (id: number) => api.post<CampaignAdmin>(`/api/v1/campaigns/${id}/publish`),
  close: (id: number, reason: string) => api.post<CampaignAdmin>(`/api/v1/campaigns/${id}/close`, { reason }),
  setCover: (id: number, file: File) => {
    const form = new FormData();
    form.append("file", file);
    return api.put<CampaignAdmin>(`/api/v1/campaigns/${id}/cover`, form);
  },
};
