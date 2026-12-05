/**
 * API hồ sơ hoàn cảnh (C01) – kiểu dữ liệu và hàm gọi.
 * Xem backend/README.md mục "Hồ sơ hoàn cảnh (C01)".
 */

import { api } from "@/lib/api/client";
import type { Page } from "@/lib/api/types";

export type ProfileStatus = "draft" | "submitted" | "need_more_info" | "approved" | "rejected";

export interface ProfileDocument {
  id: number;
  original_name: string;
  content_type: string;
  size_bytes: number;
  created_at: string;
}

export interface ProfileSummary {
  id: number;
  full_name: string | null;
  status: ProfileStatus;
  submitted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Profile extends ProfileSummary {
  owner_id: number;
  phone: string | null;
  address: string | null;
  situation: string | null;
  support_needs: string | null;
  /** Lý do Admin ghi khi duyệt / từ chối / yêu cầu bổ sung */
  review_note: string | null;
  documents: ProfileDocument[];
}

/** Các trường nội dung – gửi khi tạo/sửa (chuỗi rỗng = xoá giá trị) */
export interface ProfileFields {
  full_name: string;
  phone: string;
  address: string;
  situation: string;
  support_needs: string;
}

/** Chủ hồ sơ chỉ sửa/gửi được khi còn nháp hoặc được yêu cầu bổ sung */
export const EDITABLE: ProfileStatus[] = ["draft", "need_more_info"];
export const MAX_DOCUMENTS = 10;

export const profilesApi = {
  mine: (page: number, signal?: AbortSignal) =>
    api.get<Page<ProfileSummary>>("/api/v1/profiles", { query: { page, page_size: 20 }, signal }),
  get: (id: number, signal?: AbortSignal) => api.get<Profile>(`/api/v1/profiles/${id}`, { signal }),
  create: (fields: Partial<ProfileFields>) => api.post<Profile>("/api/v1/profiles", fields),
  update: (id: number, fields: Partial<ProfileFields>) => api.patch<Profile>(`/api/v1/profiles/${id}`, fields),
  submit: (id: number) => api.post<Profile>(`/api/v1/profiles/${id}/submit`),
  upload: (id: number, file: File) => {
    const form = new FormData();
    form.set("file", file);
    return api.post<ProfileDocument>(`/api/v1/profiles/${id}/documents`, form, { timeoutMs: 60_000 });
  },
  removeDocument: (id: number, documentId: number) =>
    api.delete(`/api/v1/profiles/${id}/documents/${documentId}`),
  document: (id: number, documentId: number) =>
    api.get<Blob>(`/api/v1/profiles/${id}/documents/${documentId}`),
};
