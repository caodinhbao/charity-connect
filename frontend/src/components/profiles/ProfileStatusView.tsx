"use client";

/**
 * C02 – Theo dõi trạng thái hồ sơ (UC02, WF04): tiến trình 4 bước, thông tin đã gửi, minh chứng,
 * kết quả / lý do của Admin, nút bổ sung khi được yêu cầu.
 */

import { Alert, ButtonLink, Card, CardBody, CardHeader, ErrorAlert, LoadingBlock, StatusBadge, useToast } from "@/components/ui";
import { isApiError } from "@/lib/api/client";
import { saveBlob } from "@/lib/api/donations";
import { EDITABLE, profilesApi, type Profile, type ProfileStatus } from "@/lib/api/profiles";
import { cn } from "@/lib/cn";
import { formatDateTime } from "@/lib/format";
import { useFetch } from "@/lib/useFetch";
import { formatSize } from "./ProfileEditor";

const STEPS = ["Bản nháp", "Đã gửi", "Đang xác minh", "Kết quả"];

/** Bước hiện tại (1–4) và bước đó đã xong chưa */
export function stepOf(status: ProfileStatus): { step: number; done: boolean } {
  switch (status) {
    case "draft": return { step: 1, done: false };
    case "submitted": return { step: 3, done: false };
    case "need_more_info": return { step: 3, done: false };
    default: return { step: 4, done: true };
  }
}

export function ProfileStatusView({ id }: { id: number }) {
  const { data, error, reload } = useFetch(`profile:${id}`, (s) => profilesApi.get(id, s));

  if (error) {
    if (isApiError(error) && error.status === 404) {
      return (
        <Alert tone="warning" title="Không tìm thấy hồ sơ"
               action={<ButtonLink href="/profiles" size="sm" variant="outline">Hồ sơ của tôi</ButtonLink>}>
          Hồ sơ không tồn tại hoặc không phải của bạn.
        </Alert>
      );
    }
    return <ErrorAlert error={error} title="Không tải được hồ sơ" onRetry={reload} />;
  }
  if (!data) return <LoadingBlock label="Đang tải hồ sơ…" />;
  return <StatusContent profile={data} />;
}

function StatusContent({ profile: p }: { profile: Profile }) {
  const toast = useToast();
  const { step, done } = stepOf(p.status);
  const editable = EDITABLE.includes(p.status);

  async function download(documentId: number, name: string) {
    try {
      saveBlob(await profilesApi.document(p.id, documentId), name);
    } catch (e) {
      toast.error(e);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="space-y-6 lg:col-span-2">
        <Card>
          <CardHeader title="Tình trạng xử lý" action={<StatusBadge status={p.status} />}
                      description={`Mã hồ sơ #${p.id}${p.submitted_at ? ` · Ngày gửi ${formatDateTime(p.submitted_at)}` : ""}`} />
          <CardBody>
            <ol aria-label="Tiến trình hồ sơ" className="grid grid-cols-4 gap-2">
              {STEPS.map((label, i) => {
                const n = i + 1;
                const state = n < step || (n === step && done) ? "done" : n === step ? "current" : "todo";
                return (
                  <li key={label} aria-current={state === "current" ? "step" : undefined}
                      className="flex flex-col items-center gap-1 text-center">
                    <span className={cn(
                      "flex h-8 w-8 items-center justify-center rounded-full text-sm font-semibold",
                      state === "done" && "bg-brand-600 text-white",
                      state === "current" && "bg-brand-100 text-brand-800 ring-2 ring-brand-500",
                      state === "todo" && "bg-slate-100 text-muted",
                    )}>
                      {state === "done" ? "✓" : n}
                    </span>
                    <span className={cn("text-xs", state === "todo" ? "text-muted" : "font-medium text-ink")}>{label}</span>
                  </li>
                );
              })}
            </ol>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Thông tin hồ sơ" />
          <CardBody>
            <dl className="space-y-3 text-sm">
              <Row label="Họ và tên">{p.full_name}</Row>
              <Row label="Số điện thoại">{p.phone}</Row>
              <Row label="Địa chỉ">{p.address}</Row>
              <Row label="Hoàn cảnh"><span className="whitespace-pre-line">{p.situation}</span></Row>
              <Row label="Nhu cầu hỗ trợ"><span className="whitespace-pre-line">{p.support_needs}</span></Row>
              <Row label="Minh chứng">
                {p.documents.length === 0 ? (
                  <span className="text-muted">Chưa có</span>
                ) : (
                  <ul className="space-y-1">
                    {p.documents.map((d) => (
                      <li key={d.id}>
                        <button type="button" onClick={() => download(d.id, d.original_name)}
                                className="break-all text-left font-medium text-brand-700 hover:underline">
                          📎 {d.original_name}
                        </button>
                        <span className="text-muted"> · {formatSize(d.size_bytes)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </Row>
            </dl>
          </CardBody>
        </Card>
      </div>

      <aside className="space-y-4">
        <ResultBox profile={p} />
        <div className="flex flex-wrap gap-2">
          {editable && (
            <ButtonLink href={`/profiles/${p.id}/edit`}>
              {p.status === "need_more_info" ? "Bổ sung thông tin" : "Tiếp tục hoàn thiện"}
            </ButtonLink>
          )}
          <ButtonLink href="/profiles" variant="outline">Quay lại danh sách</ButtonLink>
        </div>
        <p className="text-xs text-muted">Thông tin và minh chứng của hồ sơ không bao giờ được công khai.</p>
      </aside>
    </div>
  );
}

function ResultBox({ profile: p }: { profile: Profile }) {
  const note = p.review_note ? <p><strong>Ghi chú của Admin:</strong> {p.review_note}</p> : null;
  switch (p.status) {
    case "draft":
      return <Alert tone="info" title="Hồ sơ chưa gửi">Hoàn thiện các thông tin bắt buộc, tải minh chứng rồi bấm “Gửi hồ sơ”.</Alert>;
    case "submitted":
      return <Alert tone="info" title="Đang chờ xác minh">Hồ sơ đang chờ Admin kiểm tra. Kết quả sẽ hiển thị tại đây.</Alert>;
    case "need_more_info":
      return <Alert tone="warning" title="Cần bổ sung thông tin">{p.review_note ?? "Admin yêu cầu bổ sung thông tin."} Bấm “Bổ sung thông tin” để sửa và gửi lại.</Alert>;
    case "approved":
      return <Alert tone="success" title="Hồ sơ đã được duyệt">Ban quản trị sẽ lập chiến dịch gây quỹ từ hồ sơ này.{note}</Alert>;
    case "rejected":
      return <Alert tone="error" title="Hồ sơ bị từ chối">{p.review_note ? `Lý do: ${p.review_note}` : "Hồ sơ không đáp ứng điều kiện hỗ trợ."}</Alert>;
  }
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 sm:grid-cols-[10rem_1fr]">
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0 break-words text-ink">{children || <span className="text-muted">—</span>}</dd>
    </div>
  );
}
