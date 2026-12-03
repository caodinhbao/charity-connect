"use client";

/**
 * S-D02 – Kết quả thanh toán, 3 trạng thái rõ ràng (FR-DON-08):
 *   pending   → "Đang xử lý": tự hỏi lại backend vài giây một lần (chờ callback), có link tiếp tục thanh toán
 *   confirmed → "Thành công"
 *   failed    → "Thất bại" + nút thử lại (tạo giao dịch mới với key mới)
 */

import { useEffect, useState } from "react";

import { Alert, ButtonLink, Card, CardBody, ErrorAlert, LoadingBlock, Spinner } from "@/components/ui";
import { absoluteApiUrl, isApiError } from "@/lib/api/client";
import { donationsApi, type Donation } from "@/lib/api/donations";
import { formatDateTime, formatVND } from "@/lib/format";

export const POLL_MS = 2_000;
/** Sau ~1 phút vẫn pending thì dừng hỏi, để người dùng tự bấm kiểm tra lại */
export const MAX_POLLS = 30;

export function DonationResult({ id }: { id: number }) {
  const [donation, setDonation] = useState<Donation | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [polls, setPolls] = useState(0);
  const [round, setRound] = useState(0); // bấm "Kiểm tra lại" → hỏi thêm một đợt

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let count = 0;

    async function check() {
      try {
        const d = await donationsApi.get(id, controller.signal);
        setDonation(d);
        setError(null);
        count += 1;
        setPolls(count);
        if (d.status === "pending" && count < MAX_POLLS) timer = setTimeout(check, POLL_MS);
      } catch (e) {
        if (!controller.signal.aborted) setError(e);
      }
    }
    void check();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [id, round]);

  if (error && !donation) {
    if (isApiError(error) && error.status === 404) {
      return <Alert tone="error" title="Không tìm thấy giao dịch">Giao dịch không tồn tại hoặc không phải của bạn.</Alert>;
    }
    return <ErrorAlert error={error} title="Không kiểm tra được giao dịch" onRetry={() => setRound((r) => r + 1)} />;
  }
  if (!donation) return <LoadingBlock label="Đang kiểm tra giao dịch…" />;

  const campaignHref = `/campaigns/${donation.campaign_id}`;
  const summary = (
    <dl className="grid gap-3 text-sm sm:grid-cols-3">
      <Info label="Mã giao dịch" value={`#${donation.id}`} />
      <Info label="Số tiền" value={formatVND(donation.amount)} />
      <Info label="Thời gian" value={formatDateTime(donation.confirmed_at ?? donation.failed_at ?? donation.created_at)} />
    </dl>
  );

  if (donation.status === "confirmed") {
    return (
      <ResultCard icon="✓" tone="text-emerald-600" title="Quyên góp thành công!"
                  text="Cảm ơn tấm lòng của bạn. Số tiền đã được cộng vào tiến độ chiến dịch.">
        {summary}
        <div className="flex flex-wrap justify-center gap-2">
          <ButtonLink href={campaignHref}>Về trang chiến dịch</ButtonLink>
          <ButtonLink href="/account/donations" variant="outline">Lịch sử quyên góp</ButtonLink>
        </div>
      </ResultCard>
    );
  }

  if (donation.status === "failed") {
    return (
      <ResultCard icon="✕" tone="text-red-600" title="Thanh toán thất bại"
                  text="Giao dịch không thành công và không bị tính tiền. Bạn có thể thử lại.">
        {summary}
        <div className="flex flex-wrap justify-center gap-2">
          <ButtonLink href={`${campaignHref}/donate`}>Thử lại</ButtonLink>
          <ButtonLink href={campaignHref} variant="outline">Về trang chiến dịch</ButtonLink>
        </div>
      </ResultCard>
    );
  }

  const stillPolling = polls < MAX_POLLS;
  return (
    <ResultCard
      icon={stillPolling ? <Spinner size="lg" /> : "…"}
      tone="text-amber-600"
      title="Đang xử lý thanh toán"
      text={stillPolling
        ? "Đang chờ cổng thanh toán xác nhận. Trang sẽ tự cập nhật."
        : "Chưa nhận được kết quả từ cổng thanh toán. Bạn có thể kiểm tra lại hoặc tiếp tục thanh toán."}
    >
      {summary}
      <div className="flex flex-wrap justify-center gap-2">
        {donation.payment_url && (
          <ButtonLink href={absoluteApiUrl(donation.payment_url)} variant="outline">Tiếp tục thanh toán</ButtonLink>
        )}
        {!stillPolling && (
          <button type="button" onClick={() => setRound((r) => r + 1)}
                  className="text-sm font-medium text-brand-700 hover:underline">
            Kiểm tra lại
          </button>
        )}
      </div>
    </ResultCard>
  );
}

function ResultCard({ icon, tone, title, text, children }: {
  icon: React.ReactNode; tone: string; title: string; text: string; children: React.ReactNode;
}) {
  return (
    <Card className="mx-auto max-w-xl">
      <CardBody className="space-y-5 p-6 text-center sm:p-8">
        <div role="status" aria-live="polite" className="space-y-2">
          <div aria-hidden className={`mx-auto grid h-14 w-14 place-items-center text-4xl font-bold ${tone}`}>{icon}</div>
          <h1 className="text-xl font-semibold text-ink">{title}</h1>
          <p className="text-sm text-muted">{text}</p>
        </div>
        {children}
      </CardBody>
    </Card>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-canvas p-3">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="font-medium text-ink">{value}</dd>
    </div>
  );
}
