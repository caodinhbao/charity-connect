"use client";

/** S-D05 – Admin: danh sách giao dịch, lọc theo chiến dịch / trạng thái, xem chi tiết. */

import { useState } from "react";

import {
  EmptyState,
  ErrorAlert,
  LoadingBlock,
  Pagination,
  Select,
  StatusBadge,
} from "@/components/ui";
import { donationsApi, type AdminDonation, type DonationStatus } from "@/lib/api/donations";
import { formatDateTime, formatVND } from "@/lib/format";
import { useFetch } from "@/lib/useFetch";
import { CampaignSelect } from "./CampaignSelect";

const STATUSES: { value: DonationStatus | ""; label: string }[] = [
  { value: "", label: "Mọi trạng thái" },
  { value: "pending", label: "Đang xử lý" },
  { value: "confirmed", label: "Thành công" },
  { value: "failed", label: "Thất bại" },
];

export function AdminDonations() {
  const [campaignId, setCampaignId] = useState("");
  const [status, setStatus] = useState<DonationStatus | "">("");
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<number | null>(null);

  const query = { campaign_id: campaignId || undefined, status: status || undefined, page, page_size: 20 };
  const { data, error, loading, reload } = useFetch(`admin-donations:${JSON.stringify(query)}`, (s) =>
    donationsApi.adminList(query, s),
  );

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:max-w-2xl">
        <CampaignSelect value={campaignId} onChange={(v) => { setCampaignId(v); setPage(1); }} />
        <Select aria-label="Trạng thái" value={status}
                onChange={(e) => { setStatus(e.target.value as DonationStatus | ""); setPage(1); }}>
          {STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </Select>
      </div>

      {error ? (
        <ErrorAlert error={error} title="Không tải được giao dịch" onRetry={reload} />
      ) : !data ? (
        <LoadingBlock />
      ) : data.total === 0 ? (
        <EmptyState icon="🧾" title="Không có giao dịch phù hợp" />
      ) : (
        <>
          <p className="text-sm text-muted">{data.total.toLocaleString("vi-VN")} giao dịch</p>
          <ul aria-busy={loading || undefined} className="divide-y divide-line rounded-xl border border-line bg-surface">
            {data.items.map((d) => (
              <DonationRow key={d.id} donation={d} open={open === d.id}
                           onToggle={() => setOpen(open === d.id ? null : d.id)} />
            ))}
          </ul>
          <Pagination page={data.page} totalPages={data.total_pages} onChange={setPage} />
        </>
      )}
    </div>
  );
}

function DonationRow({ donation: d, open, onToggle }: { donation: AdminDonation; open: boolean; onToggle: () => void }) {
  return (
    <li>
      <button type="button" onClick={onToggle} aria-expanded={open}
              className="flex w-full flex-wrap items-center justify-between gap-2 p-4 text-left hover:bg-canvas">
        <span className="min-w-0">
          <span className="block font-medium text-ink">
            #{d.id} · {d.donor_name ?? `Người dùng #${d.donor_id}`}
            {d.is_anonymous && <span className="ml-1 text-xs font-normal text-muted">(ẩn danh công khai)</span>}
          </span>
          <span className="block text-xs text-muted">Chiến dịch #{d.campaign_id} · {formatDateTime(d.created_at)}</span>
        </span>
        <span className="flex items-center gap-3">
          <span className="font-semibold text-brand-700">{formatVND(d.amount)}</span>
          <StatusBadge status={d.status} />
        </span>
      </button>
      {open && (
        <dl className="grid gap-3 border-t border-line bg-canvas/50 p-4 text-sm sm:grid-cols-2">
          <Item label="Mã thanh toán" value={d.payment_ref} mono />
          <Item label="Người quyên góp" value={`${d.donor_name ?? "—"} (ID ${d.donor_id})`} />
          <Item label="Tạo lúc" value={formatDateTime(d.created_at)} />
          <Item label="Xác nhận / thất bại lúc"
                value={d.confirmed_at ? formatDateTime(d.confirmed_at) : d.failed_at ? formatDateTime(d.failed_at) : "—"} />
          <Item label="Lời nhắn" value={d.message ?? "—"} />
          <Item label="Cập nhật" value={formatDateTime(d.updated_at)} />
        </dl>
      )}
    </li>
  );
}

function Item({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className={mono ? "break-all font-mono text-xs" : "break-words text-ink"}>{value}</dd>
    </div>
  );
}
