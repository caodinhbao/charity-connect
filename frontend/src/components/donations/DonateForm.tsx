"use client";

/**
 * S-D01 – Form quyên góp tiền: chọn mức gợi ý hoặc tự nhập, lời nhắn, ẩn danh → thanh toán sandbox.
 *
 * Chống tạo trùng (BR-D02): mỗi "nội dung quyên góp" có một idempotency_key. Bấm lại / mạng lỗi
 * rồi gửi lại cùng nội dung → backend trả đúng giao dịch cũ. Đổi số tiền/lời nhắn → key mới.
 */

import { useEffect, useRef, useState, type FormEvent } from "react";

import {
  Alert,
  Button,
  ButtonLink,
  Card,
  CardBody,
  Checkbox,
  ErrorAlert,
  FormField,
  Input,
  ProgressBar,
  Textarea,
} from "@/components/ui";
import { absoluteApiUrl, isApiError } from "@/lib/api/client";
import type { Campaign } from "@/lib/api/campaigns";
import {
  donationsApi,
  MESSAGE_MAX,
  newIdempotencyKey,
  PRESET_AMOUNTS,
  validateAmount,
} from "@/lib/api/donations";
import { cn } from "@/lib/cn";
import { formatVND } from "@/lib/format";

/** Tách ra để test thay được (jsdom không cho chuyển trang thật) */
export const navigation = {
  assign: (url: string) => window.location.assign(url),
};

export function DonateForm({ campaign }: { campaign: Campaign }) {
  const [amountText, setAmountText] = useState(String(PRESET_AMOUNTS[1]));
  const [message, setMessage] = useState("");
  const [anonymous, setAnonymous] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<unknown>(null);
  const [submitting, setSubmitting] = useState(false);

  const keyRef = useRef(newIdempotencyKey());
  useEffect(() => {
    keyRef.current = newIdempotencyKey();
  }, [amountText, message, anonymous]);

  const parsed = validateAmount(amountText);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setFormError(null);
    const found: Record<string, string> = {};
    if (parsed.error) found.amount = parsed.error;
    if (message.length > MESSAGE_MAX) found.message = `Lời nhắn tối đa ${MESSAGE_MAX} ký tự`;
    setErrors(found);
    if (Object.keys(found).length || !parsed.amount) return;

    setSubmitting(true);
    try {
      const d = await donationsApi.create({
        campaign_id: campaign.id,
        amount: parsed.amount,
        message: message.trim() || null,
        is_anonymous: anonymous,
        idempotency_key: keyRef.current,
      });
      // Còn chờ thanh toán → sang trang sandbox; đã xử lý xong (gửi lại key cũ) → trang kết quả
      navigation.assign(d.payment_url ? absoluteApiUrl(d.payment_url) : `/donations/${d.id}/result`);
    } catch (err) {
      if (isApiError(err) && err.status === 422) {
        setErrors({ amount: err.fieldErrors.amount, message: err.fieldErrors.message });
      } else {
        if (isApiError(err) && err.code === "idempotency_key_reused") {
          keyRef.current = newIdempotencyKey();
        }
        setFormError(err);
      }
      setSubmitting(false);
    }
    // Thành công: giữ trạng thái "đang gửi" cho tới khi trình duyệt chuyển trang
  }

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <form onSubmit={onSubmit} noValidate className="space-y-5 lg:col-span-2">
        <ErrorAlert error={formError} title="Chưa tạo được giao dịch" />

        <fieldset className="space-y-3">
          <legend className="mb-2 text-sm font-medium text-ink">
            Chọn số tiền<span className="ml-0.5 text-red-600" aria-hidden>*</span>
          </legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {PRESET_AMOUNTS.map((v) => {
              const active = parsed.amount === v;
              return (
                <button
                  key={v}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setAmountText(String(v))}
                  className={cn(
                    "h-11 rounded-lg border text-sm font-semibold transition-colors",
                    active
                      ? "border-brand-600 bg-brand-50 text-brand-700"
                      : "border-line bg-surface text-ink hover:border-brand-300",
                  )}
                >
                  {formatVND(v)}
                </button>
              );
            })}
          </div>
          <FormField
            label="Hoặc nhập số khác (VND)"
            error={errors.amount}
            hint="Tối thiểu 10.000 đ, số nguyên"
          >
            <Input
              name="amount"
              inputMode="numeric"
              autoComplete="off"
              value={amountText}
              onChange={(e) => setAmountText(e.target.value)}
            />
          </FormField>
        </fieldset>

        <FormField
          label="Lời nhắn (không bắt buộc)"
          error={errors.message}
          hint={`${message.length}/${MESSAGE_MAX} ký tự`}
        >
          <Textarea
            name="message"
            rows={3}
            maxLength={MESSAGE_MAX}
            placeholder="Gửi lời động viên tới người nhận…"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />
        </FormField>

        <div className="space-y-1">
          <Checkbox
            name="is_anonymous"
            label="Quyên góp ẩn danh"
            checked={anonymous}
            onChange={(e) => setAnonymous(e.target.checked)}
          />
          <p className="pl-6 text-xs text-muted">
            Tên bạn hiện là &quot;Ẩn danh&quot; trong danh sách công khai; hệ thống vẫn lưu để bạn xem lịch sử.
          </p>
        </div>

        <Alert tone="info">
          Đây là cổng thanh toán <strong>giả lập (sandbox)</strong> dùng cho demo – không trừ tiền thật.
        </Alert>

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <ButtonLink href={`/campaigns/${campaign.id}`} variant="ghost">Quay lại</ButtonLink>
          <Button type="submit" size="lg" loading={submitting}>
            {parsed.amount ? `Thanh toán ${formatVND(parsed.amount)}` : "Thanh toán"}
          </Button>
        </div>
      </form>

      <Card className="h-fit">
        <CardBody className="space-y-3">
          <p className="text-sm text-muted">Bạn đang ủng hộ</p>
          <p className="font-semibold text-ink">{campaign.title}</p>
          <ProgressBar percent={campaign.progress_percent} />
          <p className="text-sm">
            <span className="font-semibold text-brand-700">{formatVND(campaign.raised_amount)}</span>
            <span className="text-muted"> / {formatVND(campaign.goal_amount)}</span>
          </p>
        </CardBody>
      </Card>
    </div>
  );
}
