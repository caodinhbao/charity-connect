/**
 * API quyên góp tiền (D01, `/api/v1/donations`) và hiện vật (D02, `/api/v1/in-kind`).
 * Xem backend/README.md mục "Quyên góp tiền qua sandbox" và "Quyên góp hiện vật".
 */

import { api } from "@/lib/api/client";
import type { Page } from "@/lib/api/types";

// --- Tiền -------------------------------------------------------------------------

export type DonationStatus = "pending" | "confirmed" | "failed";

export const MIN_AMOUNT = 10_000;
export const MAX_AMOUNT = 1_000_000_000;
export const MESSAGE_MAX = 200;
export const PRESET_AMOUNTS = [50_000, 100_000, 200_000, 500_000, 1_000_000];

export interface Donation {
  id: number;
  campaign_id: number;
  amount: number;
  message: string | null;
  is_anonymous: boolean;
  status: DonationStatus;
  /** Chỉ có khi còn `pending` – đường dẫn backend tới trang thanh toán sandbox */
  payment_url: string | null;
  created_at: string;
  confirmed_at: string | null;
  failed_at: string | null;
}

export interface MyDonation extends Donation {
  campaign_title: string | null;
}

export interface AdminDonation extends Donation {
  donor_id: number;
  donor_name: string | null;
  payment_ref: string;
  updated_at: string;
}

export interface DonationCreate {
  campaign_id: number;
  amount: number;
  message?: string | null;
  is_anonymous: boolean;
  idempotency_key: string;
}

// --- Hiện vật -----------------------------------------------------------------------

export type PledgeStatus = "pledged" | "received" | "delivered" | "cancelled";
export type DeliveryMethod = "drop_off" | "post";

export const DELIVERY_METHODS: { value: DeliveryMethod; label: string; hint: string }[] = [
  { value: "drop_off", label: "Mang đến", hint: "Tự mang hiện vật tới điểm tiếp nhận" },
  { value: "post", label: "Gửi bưu điện", hint: "Gửi qua bưu điện / đơn vị chuyển phát" },
];

export interface Pledge {
  id: number;
  campaign_id: number;
  item_id: number;
  item_name: string | null;
  item_unit: string | null;
  campaign_title: string | null;
  quantity: number;
  received_quantity: number | null;
  delivery_method: DeliveryMethod;
  expected_date: string;
  note: string | null;
  status: PledgeStatus;
  received_at: string | null;
  received_note: string | null;
  delivered_at: string | null;
  delivery_note: string | null;
  has_delivery_proof: boolean;
  cancelled_at: string | null;
  cancel_reason: string | null;
  created_at: string;
  /** Hướng dẫn gửi hàng – chỉ khi còn `pledged` */
  instructions: string | null;
}

export interface AdminPledge extends Pledge {
  donor_id: number;
  donor_name: string | null;
  is_overdue: boolean;
  updated_at: string;
}

export interface PledgeCreate {
  campaign_id: number;
  item_id: number;
  quantity: number;
  delivery_method: DeliveryMethod;
  expected_date: string;
  note?: string | null;
}

// --- Gọi API -----------------------------------------------------------------------

type Q = Record<string, string | number | boolean | undefined | null>;

export const donationsApi = {
  create: (data: DonationCreate) => api.post<Donation>("/api/v1/donations", data),
  get: (id: number, signal?: AbortSignal) => api.get<Donation>(`/api/v1/donations/${id}`, { signal }),
  mine: (page: number, signal?: AbortSignal) =>
    api.get<Page<MyDonation>>("/api/v1/donations/me", { query: { page, page_size: 10 }, signal }),
  adminList: (query: Q, signal?: AbortSignal) =>
    api.get<Page<AdminDonation>>("/api/v1/donations", { query, signal }),
};

export const inKindApi = {
  create: (data: PledgeCreate) => api.post<Pledge>("/api/v1/in-kind", data),
  mine: (page: number, signal?: AbortSignal) =>
    api.get<Page<Pledge>>("/api/v1/in-kind/me", { query: { page, page_size: 10 }, signal }),
  cancel: (id: number, reason?: string) =>
    api.post<Pledge>(`/api/v1/in-kind/${id}/cancel`, { reason: reason || null }),
  adminList: (query: Q, signal?: AbortSignal) =>
    api.get<Page<AdminPledge>>("/api/v1/in-kind", { query, signal }),
  receive: (id: number, received_quantity: number, note?: string) =>
    api.post<AdminPledge>(`/api/v1/in-kind/${id}/receive`, { received_quantity, note: note || null }),
  deliver: (id: number, file: File, note?: string) => {
    const form = new FormData();
    form.append("file", file);
    if (note) form.append("note", note);
    return api.post<AdminPledge>(`/api/v1/in-kind/${id}/deliver`, form);
  },
  adminCancel: (id: number, reason: string) =>
    api.post<AdminPledge>(`/api/v1/in-kind/${id}/admin-cancel`, { reason }),
  /** Minh chứng bàn giao – cần token nên tải qua API rồi mở bằng blob */
  proof: (id: number) => api.get<Blob>(`/api/v1/in-kind/${id}/proof`),
};

// --- Tiện ích -----------------------------------------------------------------------

/** Khoá idempotency cho mỗi lần thanh toán (BR-D02): 8–64 ký tự A-Z a-z 0-9 _ - */
export function newIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `k${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
}

/** Kiểm tra số tiền nhập tay (khớp backend: số nguyên VND 10.000 – 1 tỷ) */
export function validateAmount(raw: string): { amount?: number; error?: string } {
  const value = raw.replace(/\s/g, "");
  if (!value) return { error: "Vui lòng nhập số tiền" };
  // Nhận "50000" hoặc có dấu ngăn cách nghìn "50.000" / "50,000"; "50000.5" → lỗi
  const ok = /^\d+$/.test(value) || /^\d{1,3}([.,]\d{3})+$/.test(value);
  if (!ok) return { error: "Số tiền phải là số nguyên (VND)" };
  const digits = value.replace(/[.,]/g, "");
  const amount = Number(digits);
  if (amount < MIN_AMOUNT) return { error: `Tối thiểu ${MIN_AMOUNT.toLocaleString("vi-VN")} đ` };
  if (amount > MAX_AMOUNT) return { error: `Tối đa ${MAX_AMOUNT.toLocaleString("vi-VN")} đ mỗi lần` };
  return { amount };
}

/** "YYYY-MM-DD" theo giờ Việt Nam (backend tính ngày theo UTC+7) */
export function todayVN(now = new Date()): string {
  return new Date(now.getTime() + 7 * 3600_000).toISOString().slice(0, 10);
}

/** Đuôi file theo loại minh chứng backend trả (JPG/PNG/PDF) */
export function extOf(blob: Blob): string {
  return blob.type === "application/pdf" ? "pdf" : blob.type === "image/png" ? "png" : "jpg";
}

/** Lưu blob thành file tải về */
export function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
