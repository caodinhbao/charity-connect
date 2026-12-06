/** Form hồ sơ hoàn cảnh (C02, WF03) – kiểm tra phía trình duyệt; backend vẫn kiểm tra lại. */

import type { Profile, ProfileFields } from "@/lib/api/profiles";

export const EMPTY_PROFILE: ProfileFields = {
  full_name: "", phone: "", address: "", situation: "", support_needs: "",
};

export const PROFILE_LIMITS: Record<keyof ProfileFields, number> = {
  full_name: 150, phone: 20, address: 255, situation: 5000, support_needs: 2000,
};

export const PROFILE_LABELS: Record<keyof ProfileFields | "documents", string> = {
  full_name: "Họ và tên",
  phone: "Số điện thoại",
  address: "Địa chỉ liên hệ",
  situation: "Mô tả hoàn cảnh",
  support_needs: "Nhu cầu hỗ trợ",
  documents: "Minh chứng",
};

const PHONE = /^\+?[0-9 ]{8,20}$/;
const DOC_TYPES = ["image/jpeg", "image/png", "application/pdf"];
export const MAX_DOC_BYTES = 5 * 1024 * 1024;
export const DOC_ACCEPT = DOC_TYPES.join(",");

export function fieldsOf(p: Profile): ProfileFields {
  return {
    full_name: p.full_name ?? "", phone: p.phone ?? "", address: p.address ?? "",
    situation: p.situation ?? "", support_needs: p.support_needs ?? "",
  };
}

/** Chỉ các trường đã đổi so với bản đã lưu (PATCH gửi gọn) */
export function changedFields(saved: ProfileFields, current: ProfileFields): Partial<ProfileFields> {
  const out: Partial<ProfileFields> = {};
  for (const key of Object.keys(current) as (keyof ProfileFields)[]) {
    if (current[key].trim() !== saved[key].trim()) out[key] = current[key].trim();
  }
  return out;
}

/**
 * `submit = false` (lưu nháp): chỉ kiểm tra định dạng/độ dài các ô đã nhập.
 * `submit = true` (gửi hồ sơ): thêm kiểm tra đủ trường bắt buộc và có ≥ 1 minh chứng.
 */
export function validateProfile(v: ProfileFields, documents: number, submit: boolean): Record<string, string> {
  const e: Record<string, string> = {};
  for (const key of Object.keys(PROFILE_LIMITS) as (keyof ProfileFields)[]) {
    const value = v[key].trim();
    if (submit && !value) e[key] = `Vui lòng nhập ${PROFILE_LABELS[key].toLowerCase()}`;
    else if (value.length > PROFILE_LIMITS[key]) e[key] = `Tối đa ${PROFILE_LIMITS[key].toLocaleString("vi-VN")} ký tự`;
  }
  const phone = v.phone.trim();
  if (phone && !e.phone && !PHONE.test(phone)) e.phone = "Số điện thoại gồm 8–20 chữ số (có thể bắt đầu bằng +)";
  if (submit && documents < 1) e.documents = "Cần tải lên ít nhất 1 minh chứng (ảnh hoặc PDF)";
  return e;
}

/** Kiểm tra một file minh chứng trước khi tải lên */
export function validateDocument(file: File): string | null {
  if (file.type && !DOC_TYPES.includes(file.type)) return `${file.name}: chỉ chấp nhận JPG, PNG, PDF`;
  if (file.size > MAX_DOC_BYTES) return `${file.name}: tối đa 5 MB`;
  if (file.size === 0) return `${file.name}: file rỗng`;
  return null;
}

/** `details.missing` của lỗi `profile_incomplete` → lỗi theo ô */
export function missingToErrors(missing: unknown): Record<string, string> {
  const e: Record<string, string> = {};
  if (!Array.isArray(missing)) return e;
  for (const key of missing) {
    if (typeof key === "string" && key in PROFILE_LABELS) {
      e[key] = key === "documents"
        ? "Cần tải lên ít nhất 1 minh chứng (ảnh hoặc PDF)"
        : `Vui lòng nhập ${PROFILE_LABELS[key as keyof typeof PROFILE_LABELS].toLowerCase()}`;
    }
  }
  return e;
}
