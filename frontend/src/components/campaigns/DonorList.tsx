"use client";

import { useState } from "react";

import { EmptyState, ErrorAlert, LoadingBlock, Pagination } from "@/components/ui";
import { campaignsApi } from "@/lib/api/campaigns";
import { formatDateTime, formatVND } from "@/lib/format";
import { useFetch } from "@/lib/useFetch";

/** S-D04 – Người ủng hộ: chỉ giao dịch đã xác nhận; ẩn danh hiện "Ẩn danh" (backend lo) */
export function DonorList({ campaignId }: { campaignId: number }) {
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useFetch(`donors:${campaignId}:${page}`, (signal) =>
    campaignsApi.donors(campaignId, page, signal),
  );

  if (error) return <ErrorAlert error={error} title="Không tải được danh sách người ủng hộ" onRetry={reload} />;
  if (!data) return <LoadingBlock />;
  if (data.total === 0) {
    return <EmptyState icon="🤝" title="Chưa có người ủng hộ" description="Hãy là người đầu tiên chung tay!" />;
  }
  return (
    <div className="space-y-3">
      <ul aria-busy={loading || undefined} className={"divide-y divide-line " + (loading ? "opacity-60" : "")}>
        {data.items.map((d, i) => (
          <li key={`${d.confirmed_at}-${i}`} className="flex items-center justify-between gap-3 py-2.5">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-ink">{d.name}</p>
              <p className="text-xs text-muted">{formatDateTime(d.confirmed_at)}</p>
            </div>
            <p className="shrink-0 text-sm font-semibold text-brand-700">{formatVND(d.amount)}</p>
          </li>
        ))}
      </ul>
      <Pagination page={data.page} totalPages={data.total_pages} onChange={setPage} />
    </div>
  );
}
