/**
 * API Admin xác minh hồ sơ (C03) – kiểu dữ liệu, hàm gọi, bộ lọc trên URL.
 * Xem backend/README.md mục "Xác minh hồ sơ (C03)".
 */

import { api } from "@/lib/api/client";
import type { Profile, ProfileStatus, ProfileSummary } from "@/lib/api/profiles";
import type { Page } from "@/lib/api/types";

export type Decision = "approve" | "reject" | "request_info";

export interface ReviewItem extends ProfileSummary {
  owner_id: number;
}

export interface DecisionRecord {
  id: number;
  profile_id: number;
  admin_id: number;
  decision: Decision;
  from_status: ProfileStatus;
  to_status: ProfileStatus;
  note: string | null;
  created_at: string;
}

export interface ReviewDetail extends Profile {
  decisions: DecisionRecord[];
}

export const DECISIONS: Record<Decision, { label: string; done: string; noteRequired: boolean }> = {
  approve: { label: "Phê duyệt", done: "Đã phê duyệt", noteRequired: false },
  request_info: { label: "Yêu cầu bổ sung", done: "Đã yêu cầu bổ sung", noteRequired: true },
  reject: { label: "Từ chối hồ sơ", done: "Đã từ chối", noteRequired: true },
};

/** Trạng thái Admin lọc được (bản nháp không hiện với Admin) */
export const REVIEW_STATUSES: { value: ProfileStatus | ""; label: string }[] = [
  { value: "submitted", label: "Chờ xác minh" },
  { value: "need_more_info", label: "Cần bổ sung" },
  { value: "approved", label: "Đã duyệt" },
  { value: "rejected", label: "Bị từ chối" },
  { value: "", label: "Mọi trạng thái" },
];

export interface ReviewFilter {
  /** "" = mọi trạng thái; mặc định (không có trên URL) = submitted */
  status: ProfileStatus | "";
  q: string;
  page: number;
  /** Hồ sơ đang mở */
  id: number | null;
}

export function parseReviewFilter(params: URLSearchParams): ReviewFilter {
  const status = params.get("status");
  const page = Number(params.get("page"));
  const id = Number(params.get("id"));
  return {
    status: status === null ? "submitted"
      : REVIEW_STATUSES.some((s) => s.value === status) ? (status as ProfileStatus | "") : "submitted",
    q: (params.get("q") ?? "").slice(0, 100),
    page: Number.isInteger(page) && page >= 1 ? page : 1,
    id: Number.isInteger(id) && id > 0 ? id : null,
  };
}

export function reviewQueryString(f: ReviewFilter): string {
  const params = new URLSearchParams();
  if (f.status !== "submitted") params.set("status", f.status); // "" → ?status= (mọi trạng thái)
  if (f.q.trim()) params.set("q", f.q.trim());
  if (f.page > 1) params.set("page", String(f.page));
  if (f.id) params.set("id", String(f.id));
  return params.toString();
}

export const verificationApi = {
  list: (f: Pick<ReviewFilter, "status" | "q" | "page">, signal?: AbortSignal) =>
    api.get<Page<ReviewItem>>("/api/v1/verification/profiles", {
      query: { status: f.status, q: f.q.trim(), page: f.page, page_size: 10 },
      signal,
    }),
  get: (id: number, signal?: AbortSignal) =>
    api.get<ReviewDetail>(`/api/v1/verification/profiles/${id}`, { signal }),
  decide: (id: number, decision: Decision, note: string) =>
    api.post<DecisionRecord>(`/api/v1/verification/profiles/${id}/decision`, {
      decision,
      note: note.trim() || null,
    }),
};
