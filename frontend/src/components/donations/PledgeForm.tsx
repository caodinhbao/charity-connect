"use client";

/**
 * S-D06 – Cam kết hiện vật: chọn món chiến dịch cần, số lượng, cách gửi, ngày dự kiến, ghi chú.
 * Gửi xong hiện hướng dẫn gửi hàng (UC07 bước 4).
 */

import { useState, type FormEvent } from "react";

import {
  Alert,
  Button,
  ButtonLink,
  ErrorAlert,
  FormField,
  Input,
  Select,
  Textarea,
  useToast,
} from "@/components/ui";
import { isApiError } from "@/lib/api/client";
import type { Campaign } from "@/lib/api/campaigns";
import { DELIVERY_METHODS, inKindApi, todayVN, type DeliveryMethod, type Pledge } from "@/lib/api/donations";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/format";

const NOTE_MAX = 500;

export function PledgeForm({ campaign, initialItemId }: { campaign: Campaign; initialItemId?: number }) {
  const toast = useToast();
  const items = campaign.needed_items;
  const today = todayVN();

  const [itemId, setItemId] = useState(
    String(items.find((i) => i.id === initialItemId)?.id ?? items[0]?.id ?? ""),
  );
  const [quantity, setQuantity] = useState("1");
  const [method, setMethod] = useState<DeliveryMethod>("drop_off");
  const [expected, setExpected] = useState(today);
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<unknown>(null);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState<Pledge | null>(null);

  const item = items.find((i) => String(i.id) === itemId);

  if (items.length === 0) {
    return (
      <Alert tone="info" title="Chiến dịch không nhận hiện vật">
        Bạn có thể ủng hộ bằng tiền ở trang chiến dịch.
      </Alert>
    );
  }
  if (done) return <PledgeDone pledge={done} />;

  function validate() {
    const found: Record<string, string> = {};
    if (!item) found.item_id = "Vui lòng chọn hiện vật";
    if (!/^\d+$/.test(quantity.trim()) || Number(quantity) < 1) {
      found.quantity = "Số lượng phải là số nguyên lớn hơn 0";
    } else if (Number(quantity) > 1_000_000) {
      found.quantity = "Số lượng quá lớn";
    }
    if (!expected) found.expected_date = "Vui lòng chọn ngày dự kiến";
    else if (expected < today || expected > campaign.end_date) {
      found.expected_date = `Chọn từ ${formatDate(today)} đến ${formatDate(campaign.end_date)}`;
    }
    return found;
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setFormError(null);
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length) return;

    setSubmitting(true);
    try {
      const p = await inKindApi.create({
        campaign_id: campaign.id,
        item_id: Number(itemId),
        quantity: Number(quantity),
        delivery_method: method,
        expected_date: expected,
        note: note.trim() || null,
      });
      toast.success("Đã ghi nhận cam kết. Cảm ơn bạn!");
      setDone(p);
    } catch (err) {
      if (isApiError(err) && err.status === 422) setErrors(err.fieldErrors);
      else if (isApiError(err) && err.code === "invalid_expected_date") {
        setErrors({ expected_date: err.message });
      } else if (isApiError(err) && err.code === "item_not_in_campaign") {
        setErrors({ item_id: err.message });
      } else setFormError(err);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="max-w-2xl space-y-5">
      <ErrorAlert error={formError} title="Chưa ghi nhận được cam kết" />

      <FormField label="Hiện vật" required error={errors.item_id}>
        <Select name="item_id" value={itemId} onChange={(e) => setItemId(e.target.value)}>
          {items.map((i) => (
            <option key={i.id} value={i.id}>
              {i.name} – còn thiếu {i.remaining_quantity.toLocaleString("vi-VN")} {i.unit}
            </option>
          ))}
        </Select>
      </FormField>
      {item && (
        <p className="-mt-3 text-xs text-muted">
          Cần {item.quantity.toLocaleString("vi-VN")} {item.unit} · đã cam kết{" "}
          {item.pledged_quantity.toLocaleString("vi-VN")} · đã nhận {item.received_quantity.toLocaleString("vi-VN")}
        </p>
      )}

      <FormField label={`Số lượng${item ? ` (${item.unit})` : ""}`} required error={errors.quantity}>
        <Input
          name="quantity"
          type="number"
          inputMode="numeric"
          min={1}
          step={1}
          value={quantity}
          onChange={(e) => setQuantity(e.target.value)}
        />
      </FormField>

      <fieldset>
        <legend className="mb-2 text-sm font-medium text-ink">
          Cách gửi<span className="ml-0.5 text-red-600" aria-hidden>*</span>
        </legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {DELIVERY_METHODS.map((m) => (
            <label
              key={m.value}
              className={cn(
                "flex cursor-pointer gap-3 rounded-lg border p-3",
                method === m.value ? "border-brand-600 bg-brand-50" : "border-line",
              )}
            >
              <input
                type="radio"
                name="delivery_method"
                value={m.value}
                checked={method === m.value}
                onChange={() => setMethod(m.value)}
                className="mt-1 accent-brand-600"
              />
              <span>
                <span className="block text-sm font-medium text-ink">{m.label}</span>
                <span className="block text-xs text-muted">{m.hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <FormField label="Ngày dự kiến gửi / mang đến" required error={errors.expected_date}
                 hint={`Trước ngày kết thúc chiến dịch (${formatDate(campaign.end_date)})`}>
        <Input
          name="expected_date"
          type="date"
          min={today}
          max={campaign.end_date}
          value={expected}
          onChange={(e) => setExpected(e.target.value)}
        />
      </FormField>

      <FormField label="Ghi chú (không bắt buộc)" error={errors.note} hint={`${note.length}/${NOTE_MAX} ký tự`}>
        <Textarea
          name="note"
          rows={3}
          maxLength={NOTE_MAX}
          placeholder="Ví dụ: áo size M, còn mới 90%…"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </FormField>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <ButtonLink href={`/campaigns/${campaign.id}`} variant="ghost">Quay lại</ButtonLink>
        <Button type="submit" size="lg" loading={submitting}>Cam kết</Button>
      </div>
    </form>
  );
}

function PledgeDone({ pledge }: { pledge: Pledge }) {
  return (
    <div className="max-w-2xl space-y-4">
      <Alert tone="success" title={`Đã ghi nhận cam kết #${pledge.id}`}>
        {pledge.quantity.toLocaleString("vi-VN")} {pledge.item_unit} {pledge.item_name} · dự kiến{" "}
        {formatDate(pledge.expected_date)}
      </Alert>
      {pledge.instructions && (
        <Alert tone="info" title="Hướng dẫn gửi hàng">{pledge.instructions}</Alert>
      )}
      <p className="text-sm text-muted">
        Khi ban tổ chức nhận được hàng, trạng thái sẽ chuyển sang &quot;Đã tiếp nhận&quot;. Bạn theo dõi ở
        Lịch sử quyên góp.
      </p>
      <div className="flex flex-wrap gap-2">
        <ButtonLink href="/account/donations?tab=in-kind">Xem lịch sử quyên góp</ButtonLink>
        <ButtonLink href={`/campaigns/${pledge.campaign_id}`} variant="outline">Về trang chiến dịch</ButtonLink>
      </div>
    </div>
  );
}
