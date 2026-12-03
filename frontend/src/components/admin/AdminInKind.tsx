"use client";

/**
 * S-D07 – Admin quản lý hiện vật: lọc theo chiến dịch / trạng thái / quá hạn;
 * xác nhận "đã tiếp nhận" (số thực nhận), "đã bàn giao" (bắt buộc ảnh/biên bản), huỷ cam kết quá hạn.
 * Nút chỉ hiện đúng bước kế tiếp; backend vẫn chặn chuyển sai thứ tự (409).
 */

import { useState, type FormEvent } from "react";

import {
  Badge,
  Button,
  EmptyState,
  ErrorAlert,
  FormField,
  Input,
  LoadingBlock,
  Pagination,
  Select,
  StatusBadge,
  useToast,
} from "@/components/ui";
import { isApiError } from "@/lib/api/client";
import {
  DELIVERY_METHODS,
  extOf,
  inKindApi,
  saveBlob,
  type AdminPledge,
  type PledgeStatus,
} from "@/lib/api/donations";
import { formatDate, formatDateTime } from "@/lib/format";
import { useFetch } from "@/lib/useFetch";
import { CampaignSelect } from "./CampaignSelect";

const STATUSES: { value: PledgeStatus | "overdue" | ""; label: string }[] = [
  { value: "", label: "Mọi trạng thái" },
  { value: "pledged", label: "Đã cam kết (chờ hàng)" },
  { value: "overdue", label: "Quá hạn chưa gửi" },
  { value: "received", label: "Đã tiếp nhận (chờ bàn giao)" },
  { value: "delivered", label: "Đã bàn giao" },
  { value: "cancelled", label: "Đã huỷ" },
];

const PROOF_ACCEPT = "image/jpeg,image/png,application/pdf";

export function AdminInKind() {
  const [campaignId, setCampaignId] = useState("");
  const [filter, setFilter] = useState<(typeof STATUSES)[number]["value"]>("");
  const [page, setPage] = useState(1);

  const query = {
    campaign_id: campaignId || undefined,
    status: filter && filter !== "overdue" ? filter : undefined,
    overdue: filter === "overdue" ? true : undefined,
    page,
    page_size: 20,
  };
  const { data, error, loading, reload } = useFetch(`admin-in-kind:${JSON.stringify(query)}`, (s) =>
    inKindApi.adminList(query, s),
  );

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:max-w-2xl">
        <CampaignSelect value={campaignId} onChange={(v) => { setCampaignId(v); setPage(1); }} />
        <Select aria-label="Trạng thái" value={filter}
                onChange={(e) => { setFilter(e.target.value as typeof filter); setPage(1); }}>
          {STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </Select>
      </div>

      {error ? (
        <ErrorAlert error={error} title="Không tải được danh sách hiện vật" onRetry={reload} />
      ) : !data ? (
        <LoadingBlock />
      ) : data.total === 0 ? (
        <EmptyState icon="📦" title="Không có cam kết phù hợp" />
      ) : (
        <>
          <p className="text-sm text-muted">{data.total.toLocaleString("vi-VN")} cam kết</p>
          <ul aria-busy={loading || undefined} className="space-y-3">
            {data.items.map((p) => <PledgeCard key={p.id} pledge={p} onChanged={reload} />)}
          </ul>
          <Pagination page={data.page} totalPages={data.total_pages} onChange={setPage} />
        </>
      )}
    </div>
  );
}

type Action = "receive" | "deliver" | "cancel" | null;

function PledgeCard({ pledge: p, onChanged }: { pledge: AdminPledge; onChanged: () => void }) {
  const toast = useToast();
  const [action, setAction] = useState<Action>(null);
  const method = DELIVERY_METHODS.find((m) => m.value === p.delivery_method)?.label;

  async function downloadProof() {
    try {
      const blob = await inKindApi.proof(p.id);
      saveBlob(blob, `minh-chung-ban-giao-${p.id}.${extOf(blob)}`);
    } catch (e) {
      toast.error(e);
    }
  }

  function done(message: string) {
    toast.success(message);
    setAction(null);
    onChanged();
  }

  return (
    <li className="space-y-3 rounded-xl border border-line bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <p className="font-medium text-ink">
            #{p.id} · {p.quantity.toLocaleString("vi-VN")} {p.item_unit} {p.item_name}
          </p>
          <p className="text-sm text-muted">
            {p.donor_name ?? `Người dùng #${p.donor_id}`} · {p.campaign_title ?? `Chiến dịch #${p.campaign_id}`}
          </p>
          <p className="text-xs text-muted">
            {method} · dự kiến {formatDate(p.expected_date)} · tạo {formatDateTime(p.created_at)}
          </p>
          {p.note && <p className="text-sm text-muted">Ghi chú: {p.note}</p>}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {p.is_overdue && <Badge tone="danger">Quá hạn</Badge>}
          <StatusBadge status={p.status} />
        </div>
      </div>

      {p.received_quantity !== null && (
        <p className="text-sm">
          Cam kết <strong>{p.quantity.toLocaleString("vi-VN")}</strong> · thực nhận{" "}
          <strong>{p.received_quantity.toLocaleString("vi-VN")}</strong> {p.item_unit}
          {p.received_note && <span className="text-muted"> · {p.received_note}</span>}
        </p>
      )}
      {p.status === "delivered" && (
        <p className="text-sm text-muted">
          Bàn giao {p.delivered_at && formatDateTime(p.delivered_at)}
          {p.delivery_note && ` · ${p.delivery_note}`}
          {p.has_delivery_proof && (
            <button type="button" onClick={downloadProof} className="ml-2 font-medium text-brand-700 hover:underline">
              Tải minh chứng
            </button>
          )}
        </p>
      )}
      {p.status === "cancelled" && p.cancel_reason && (
        <p className="text-sm text-muted">Lý do huỷ: {p.cancel_reason}</p>
      )}

      {action === null && (
        <div className="flex flex-wrap gap-2">
          {p.status === "pledged" && (
            <Button size="sm" onClick={() => setAction("receive")}>Đã tiếp nhận</Button>
          )}
          {p.status === "received" && (
            <Button size="sm" onClick={() => setAction("deliver")}>Đã bàn giao</Button>
          )}
          {p.status === "pledged" && p.is_overdue && (
            <Button size="sm" variant="outline" onClick={() => setAction("cancel")}>Huỷ (quá hạn)</Button>
          )}
        </div>
      )}
      {action === "receive" && (
        <ReceiveForm pledge={p} onCancel={() => setAction(null)} onDone={() => done(`Đã tiếp nhận cam kết #${p.id}`)} />
      )}
      {action === "deliver" && (
        <DeliverForm pledge={p} onCancel={() => setAction(null)} onDone={() => done(`Đã bàn giao cam kết #${p.id}`)} />
      )}
      {action === "cancel" && (
        <CancelForm pledge={p} onCancel={() => setAction(null)} onDone={() => done(`Đã huỷ cam kết #${p.id}`)} />
      )}
    </li>
  );
}

interface FormProps {
  pledge: AdminPledge;
  onCancel: () => void;
  onDone: () => void;
}

/** Khung form thao tác: lỗi chuyển trạng thái (409) → báo và tải lại danh sách */
function useAction(onDone: () => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [fieldError, setFieldError] = useState<string>();

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    setFieldError(undefined);
    try {
      await fn();
      onDone();
    } catch (e) {
      if (isApiError(e) && e.status === 422) setFieldError(Object.values(e.fieldErrors)[0] ?? e.message);
      else setError(e);
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, fieldError, setFieldError, run };
}

function Actions({ busy, label, onCancel, danger }: { busy: boolean; label: string; onCancel: () => void; danger?: boolean }) {
  return (
    <div className="flex gap-2">
      <Button type="submit" size="sm" variant={danger ? "danger" : "primary"} loading={busy}>{label}</Button>
      <Button size="sm" variant="ghost" onClick={onCancel}>Đóng</Button>
    </div>
  );
}

function ReceiveForm({ pledge, onCancel, onDone }: FormProps) {
  const [qty, setQty] = useState(String(pledge.quantity));
  const [note, setNote] = useState("");
  const a = useAction(onDone);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!/^\d+$/.test(qty) || Number(qty) < 1) return a.setFieldError("Số thực nhận phải là số nguyên lớn hơn 0");
    void a.run(() => inKindApi.receive(pledge.id, Number(qty), note.trim()));
  }
  return (
    <form onSubmit={submit} noValidate className="space-y-3 rounded-lg bg-canvas p-3">
      <ErrorAlert error={a.error} title="Không cập nhật được" />
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField label={`Số lượng thực nhận (${pledge.item_unit})`} required error={a.fieldError}
                   hint={`Cam kết ${pledge.quantity}; có thể khác nếu nhận thiếu/dư`}>
          <Input type="number" min={1} step={1} inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} />
        </FormField>
        <FormField label="Ghi chú">
          <Input maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
        </FormField>
      </div>
      <Actions busy={a.busy} label="Xác nhận đã tiếp nhận" onCancel={onCancel} />
    </form>
  );
}

function DeliverForm({ pledge, onCancel, onDone }: FormProps) {
  const [file, setFile] = useState<File | null>(null);
  const [note, setNote] = useState("");
  const a = useAction(onDone);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!file) return a.setFieldError("Cần tải lên ảnh hoặc biên bản bàn giao");
    if (file.size > 5 * 1024 * 1024) return a.setFieldError("File tối đa 5 MB");
    void a.run(() => inKindApi.deliver(pledge.id, file, note.trim()));
  }
  return (
    <form onSubmit={submit} noValidate className="space-y-3 rounded-lg bg-canvas p-3">
      <ErrorAlert error={a.error} title="Không cập nhật được" />
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField label="Minh chứng bàn giao" required error={a.fieldError} hint="Ảnh JPG/PNG hoặc biên bản PDF, tối đa 5 MB">
          <Input type="file" accept={PROOF_ACCEPT} className="py-1.5"
                 onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        </FormField>
        <FormField label="Ghi chú">
          <Input maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
        </FormField>
      </div>
      <Actions busy={a.busy} label="Xác nhận đã bàn giao" onCancel={onCancel} />
    </form>
  );
}

function CancelForm({ pledge, onCancel, onDone }: FormProps) {
  const [reason, setReason] = useState("");
  const a = useAction(onDone);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!reason.trim()) return a.setFieldError("Vui lòng nhập lý do huỷ");
    void a.run(() => inKindApi.adminCancel(pledge.id, reason.trim()));
  }
  return (
    <form onSubmit={submit} noValidate className="space-y-3 rounded-lg bg-canvas p-3">
      <ErrorAlert error={a.error} title="Không huỷ được" />
      <FormField label="Lý do huỷ" required error={a.fieldError}
                 hint={`Quá ngày dự kiến ${formatDate(pledge.expected_date)} mà chưa nhận được hàng`}>
        <Input maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
      </FormField>
      <Actions busy={a.busy} label="Huỷ cam kết" onCancel={onCancel} danger />
    </form>
  );
}
