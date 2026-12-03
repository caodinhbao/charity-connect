/**
 * Form tạo/sửa chiến dịch (S-C05): giá trị form (chuỗi) ↔ dữ liệu API, kiểm tra khớp backend
 * (campaigns/schemas.py). Lỗi trả về theo tên trường backend (`needed_items.0.quantity`) để
 * dùng chung với `ApiError.fieldErrors`.
 */

import { MAX_GOAL, type CampaignAdmin, type CampaignInput } from "@/lib/api/campaigns";

export interface ItemRow {
  name: string;
  unit: string;
  quantity: string;
}

export interface CampaignFormValues {
  title: string;
  description: string;
  goal_amount: string;
  category: string;
  region: string;
  start_date: string;
  end_date: string;
  needed_items: ItemRow[];
  is_featured: boolean;
}

export const MAX_ITEMS = 50;

/** Trường được sửa sau khi công khai (FR-CAM-04) */
export const PUBLISHED_EDITABLE = new Set<keyof CampaignFormValues>(["description", "is_featured"]);

export function emptyForm(today: string): CampaignFormValues {
  return {
    title: "",
    description: "",
    goal_amount: "",
    category: "",
    region: "",
    start_date: today,
    end_date: "",
    needed_items: [],
    is_featured: false,
  };
}

export function formFromCampaign(c: CampaignAdmin): CampaignFormValues {
  return {
    title: c.title,
    description: c.description,
    goal_amount: String(c.goal_amount),
    category: c.category ?? "",
    region: c.region ?? "",
    start_date: c.start_date,
    end_date: c.end_date,
    needed_items: c.needed_items.map((i) => ({ name: i.name, unit: i.unit, quantity: String(i.quantity) })),
    is_featured: c.is_featured,
  };
}

/** "50000000" hoặc có dấu ngăn cách nghìn "50.000.000"; "1,5" / "2.5" → null (không phải số nguyên) */
export function toInt(raw: string): number | null {
  const v = raw.replace(/\s/g, "");
  if (/^\d+$/.test(v)) return Number(v);
  if (/^\d{1,3}([.,]\d{3})+$/.test(v)) return Number(v.replace(/[.,]/g, ""));
  return null;
}

/**
 * Kiểm tra. `today` dạng YYYY-MM-DD. `checkPast=false` khi sửa chiến dịch đã có ngày cũ
 * (backend chỉ chặn ngày kết thúc đã qua khi đổi ngày).
 */
export function validateCampaign(v: CampaignFormValues, today: string, checkPast = true): Record<string, string> {
  const e: Record<string, string> = {};
  if (!v.title.trim()) e.title = "Vui lòng nhập tiêu đề";
  else if (v.title.trim().length > 200) e.title = "Tiêu đề tối đa 200 ký tự";
  if (!v.description.trim()) e.description = "Vui lòng nhập mô tả";
  else if (v.description.trim().length > 10_000) e.description = "Mô tả tối đa 10.000 ký tự";

  const goal = toInt(v.goal_amount);
  if (!v.goal_amount.trim()) e.goal_amount = "Vui lòng nhập mục tiêu";
  else if (goal === null || goal <= 0) e.goal_amount = "Mục tiêu phải là số nguyên VND lớn hơn 0";
  else if (goal > MAX_GOAL) e.goal_amount = "Mục tiêu tối đa 100 tỷ đồng";

  if (v.category.trim().length > 50) e.category = "Danh mục tối đa 50 ký tự";
  if (v.region.trim().length > 100) e.region = "Khu vực tối đa 100 ký tự";

  if (!v.start_date) e.start_date = "Vui lòng chọn ngày bắt đầu";
  if (!v.end_date) e.end_date = "Vui lòng chọn ngày kết thúc";
  else if (v.start_date && v.end_date <= v.start_date) e.end_date = "Ngày kết thúc phải sau ngày bắt đầu";
  else if (checkPast && v.end_date < today) e.end_date = "Ngày kết thúc đã qua";

  if (v.needed_items.length > MAX_ITEMS) e.needed_items = `Tối đa ${MAX_ITEMS} hiện vật`;
  const seen = new Set<string>();
  v.needed_items.forEach((row, i) => {
    const name = row.name.trim();
    if (!name) e[`needed_items.${i}.name`] = "Nhập tên hiện vật";
    else if (name.length > 150) e[`needed_items.${i}.name`] = "Tối đa 150 ký tự";
    else if (seen.has(name.toLocaleLowerCase("vi"))) e[`needed_items.${i}.name`] = "Tên hiện vật bị trùng";
    seen.add(name.toLocaleLowerCase("vi"));
    if (!row.unit.trim()) e[`needed_items.${i}.unit`] = "Nhập đơn vị";
    else if (row.unit.trim().length > 30) e[`needed_items.${i}.unit`] = "Tối đa 30 ký tự";
    const q = toInt(row.quantity);
    if (q === null || q <= 0) e[`needed_items.${i}.quantity`] = "Số nguyên > 0";
    else if (q > 1_000_000) e[`needed_items.${i}.quantity`] = "Tối đa 1.000.000";
  });
  return e;
}

export function toInput(v: CampaignFormValues): CampaignInput {
  return {
    title: v.title.trim(),
    description: v.description.trim(),
    goal_amount: toInt(v.goal_amount) ?? 0,
    category: v.category.trim() || null,
    region: v.region.trim() || null,
    start_date: v.start_date,
    end_date: v.end_date,
    needed_items: v.needed_items.map((r) => ({
      name: r.name.trim(),
      unit: r.unit.trim(),
      quantity: toInt(r.quantity) ?? 0,
    })),
  };
}

/** Chỉ các trường đã đổi so với bản gốc (PATCH gọn, tránh đụng trường bị khoá) */
export function changedFields(
  original: CampaignFormValues,
  current: CampaignFormValues,
  allowed?: Set<keyof CampaignFormValues>,
): Partial<CampaignInput> & { is_featured?: boolean } {
  const a = toInput(original);
  const b = toInput(current);
  const out: Record<string, unknown> = {};
  (Object.keys(b) as (keyof CampaignInput)[]).forEach((k) => {
    if (allowed && !allowed.has(k)) return;
    if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) out[k] = b[k];
  });
  if ((!allowed || allowed.has("is_featured")) && original.is_featured !== current.is_featured) {
    out.is_featured = current.is_featured;
  }
  return out;
}
