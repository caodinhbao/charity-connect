"use client";

/** S-C05 – Các ô nhập của chiến dịch (dùng cho cả Tạo và Sửa). Component "điều khiển": state nằm ở cha. */

import { Button, Checkbox, FormField, Input, Textarea } from "@/components/ui";
import { campaignsApi } from "@/lib/api/campaigns";
import { MAX_ITEMS, toInt, type CampaignFormValues, type ItemRow } from "@/lib/campaignForm";
import { formatVND } from "@/lib/format";
import { useFetch } from "@/lib/useFetch";

interface Props {
  values: CampaignFormValues;
  onChange: (v: CampaignFormValues) => void;
  errors: Record<string, string>;
  /** Trường bị khoá (chiến dịch đã công khai) */
  locked?: (field: keyof CampaignFormValues) => boolean;
  /** Hiện ô "Nổi bật" (chỉ khi sửa) */
  showFeatured?: boolean;
}

export function CampaignForm({ values: v, onChange, errors, locked = () => false, showFeatured }: Props) {
  const options = useFetch("campaign-filters", (s) => campaignsApi.filters(s));
  const set = <K extends keyof CampaignFormValues>(k: K, value: CampaignFormValues[K]) => onChange({ ...v, [k]: value });
  const setItem = (i: number, patch: Partial<ItemRow>) =>
    set("needed_items", v.needed_items.map((row, j) => (j === i ? { ...row, ...patch } : row)));
  const goal = toInt(v.goal_amount);

  return (
    <div className="space-y-5">
      <FormField label="Tiêu đề" required error={errors.title}>
        <Input name="title" maxLength={200} disabled={locked("title")} value={v.title}
               onChange={(e) => set("title", e.target.value)} />
      </FormField>

      <FormField
        label="Mô tả công khai"
        required
        error={errors.description}
        hint="Không ghi số CCCD, số điện thoại, địa chỉ chi tiết hay giấy tờ của người nhận (BR-C05)."
      >
        <Textarea name="description" rows={8} maxLength={10_000} disabled={locked("description")}
                  value={v.description} onChange={(e) => set("description", e.target.value)} />
      </FormField>

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Mục tiêu (VND)" required error={errors.goal_amount}
                   hint={goal ? formatVND(goal) : "Số nguyên, ví dụ 50000000"}>
          <Input name="goal_amount" inputMode="numeric" disabled={locked("goal_amount")} value={v.goal_amount}
                 onChange={(e) => set("goal_amount", e.target.value)} />
        </FormField>
        {showFeatured && (
          <div className="flex items-end pb-2">
            <Checkbox label="Đánh dấu nổi bật (hiện ở trang chủ)" checked={v.is_featured}
                      disabled={locked("is_featured")} onChange={(e) => set("is_featured", e.target.checked)} />
          </div>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Danh mục" error={errors.category} hint="Ví dụ: y-te, giao-duc">
          <Input name="category" list="category-options" maxLength={50} disabled={locked("category")}
                 value={v.category} onChange={(e) => set("category", e.target.value)} />
        </FormField>
        <FormField label="Khu vực" error={errors.region} hint="Tỉnh/thành, không ghi địa chỉ chi tiết">
          <Input name="region" list="region-options" maxLength={100} disabled={locked("region")}
                 value={v.region} onChange={(e) => set("region", e.target.value)} />
        </FormField>
        <datalist id="category-options">
          {options.data?.categories.map((c) => <option key={c} value={c} />)}
        </datalist>
        <datalist id="region-options">
          {options.data?.regions.map((r) => <option key={r} value={r} />)}
        </datalist>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Ngày bắt đầu" required error={errors.start_date}>
          <Input name="start_date" type="date" disabled={locked("start_date")} value={v.start_date}
                 onChange={(e) => set("start_date", e.target.value)} />
        </FormField>
        <FormField label="Ngày kết thúc" required error={errors.end_date}>
          <Input name="end_date" type="date" min={v.start_date || undefined} disabled={locked("end_date")}
                 value={v.end_date} onChange={(e) => set("end_date", e.target.value)} />
        </FormField>
      </div>

      <fieldset className="space-y-3" disabled={locked("needed_items")}>
        <legend className="text-sm font-medium text-ink">Hiện vật cần (không bắt buộc)</legend>
        {errors.needed_items && <p role="alert" className="text-xs text-red-600">{errors.needed_items}</p>}
        {v.needed_items.length === 0 && (
          <p className="text-sm text-muted">Chưa có hiện vật. Bỏ trống nếu chiến dịch chỉ nhận tiền.</p>
        )}
        {v.needed_items.map((row, i) => (
          <div key={i} className="grid grid-cols-[1fr_auto] gap-2 rounded-lg border border-line p-3 sm:grid-cols-[2fr_1fr_1fr_auto]">
            <FormField label={`Tên hiện vật ${i + 1}`} error={errors[`needed_items.${i}.name`]} className="col-span-2 sm:col-span-1">
              <Input maxLength={150} value={row.name} onChange={(e) => setItem(i, { name: e.target.value })} />
            </FormField>
            <FormField label="Đơn vị" error={errors[`needed_items.${i}.unit`]}>
              <Input maxLength={30} placeholder="cái, kg…" value={row.unit}
                     onChange={(e) => setItem(i, { unit: e.target.value })} />
            </FormField>
            <FormField label="Số lượng" error={errors[`needed_items.${i}.quantity`]}>
              <Input inputMode="numeric" value={row.quantity} onChange={(e) => setItem(i, { quantity: e.target.value })} />
            </FormField>
            {!locked("needed_items") && (
              <div className="col-span-2 flex items-end sm:col-span-1">
                <Button variant="ghost" size="sm" aria-label={`Xoá hiện vật ${i + 1}`}
                        onClick={() => set("needed_items", v.needed_items.filter((_, j) => j !== i))}>
                  Xoá
                </Button>
              </div>
            )}
          </div>
        ))}
        {!locked("needed_items") && v.needed_items.length < MAX_ITEMS && (
          <Button variant="outline" size="sm"
                  onClick={() => set("needed_items", [...v.needed_items, { name: "", unit: "", quantity: "" }])}>
            + Thêm hiện vật
          </Button>
        )}
      </fieldset>
    </div>
  );
}
