"use client";

/** S-C04 – Admin: danh sách chiến dịch mọi trạng thái (kể cả nháp), lọc, thao tác nhanh. */

import Link from "next/link";
import { useState, type FormEvent } from "react";

import {
  Badge,
  Button,
  ButtonLink,
  EmptyState,
  ErrorAlert,
  Input,
  LoadingBlock,
  Pagination,
  Select,
  StatusBadge,
} from "@/components/ui";
import { adminCampaignsApi, type CampaignStatus } from "@/lib/api/campaigns";
import { formatDate, formatVND } from "@/lib/format";
import { useFetch } from "@/lib/useFetch";

export function AdminCampaignList() {
  const [status, setStatus] = useState<CampaignStatus | "">("");
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);

  const query = { status, q, page, page_size: 20, sort: "newest" as const };
  const { data, error, loading, reload } = useFetch(`admin-campaigns:${JSON.stringify(query)}`, (s) =>
    adminCampaignsApi.list(query, s),
  );

  function onSearch(e: FormEvent) {
    e.preventDefault();
    setQ(search.trim());
    setPage(1);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <form role="search" onSubmit={onSearch} className="grid flex-1 gap-2 sm:max-w-2xl sm:grid-cols-[1fr_auto_12rem]">
          <Input type="search" aria-label="Tìm theo tiêu đề" placeholder="Tìm theo tiêu đề…" value={search}
                 onChange={(e) => setSearch(e.target.value)} />
          <Button type="submit" variant="outline">Tìm</Button>
          <Select aria-label="Trạng thái" value={status}
                  onChange={(e) => { setStatus(e.target.value as CampaignStatus | ""); setPage(1); }}>
            <option value="">Mọi trạng thái</option>
            <option value="draft">Bản nháp</option>
            <option value="published">Đang gây quỹ</option>
            <option value="closed">Đã kết thúc</option>
          </Select>
        </form>
        <ButtonLink href="/admin/campaigns/new">+ Tạo chiến dịch</ButtonLink>
      </div>

      {error ? (
        <ErrorAlert error={error} title="Không tải được chiến dịch" onRetry={reload} />
      ) : !data ? (
        <LoadingBlock />
      ) : data.total === 0 ? (
        <EmptyState icon="📣" title={q || status ? "Không có chiến dịch phù hợp" : "Chưa có chiến dịch nào"}
                    action={<ButtonLink href="/admin/campaigns/new">Tạo chiến dịch đầu tiên</ButtonLink>} />
      ) : (
        <>
          <ul aria-busy={loading || undefined} className="divide-y divide-line rounded-xl border border-line bg-surface">
            {data.items.map((c) => (
              <li key={c.id} className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <StatusBadge status={c.status} />
                    {c.is_featured && <Badge tone="warning">Nổi bật</Badge>}
                    {c.status !== c.stored_status && <Badge>Hết hạn</Badge>}
                  </div>
                  <Link href={`/admin/campaigns/${c.id}`} className="block truncate font-medium text-ink hover:text-brand-700">
                    #{c.id} · {c.title}
                  </Link>
                  <p className="text-xs text-muted">
                    Hồ sơ #{c.profile_id} · {formatDate(c.start_date)} – {formatDate(c.end_date)}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-3 text-sm">
                  <span className="text-right">
                    <span className="block font-semibold text-brand-700">{formatVND(c.raised_amount)}</span>
                    <span className="block text-xs text-muted">/ {formatVND(c.goal_amount)} · {Math.round(c.progress_percent)}%</span>
                  </span>
                  <ButtonLink href={`/admin/campaigns/${c.id}`} size="sm" variant="outline">
                    {c.stored_status === "draft" ? "Sửa / Công khai" : "Quản lý"}
                  </ButtonLink>
                </div>
              </li>
            ))}
          </ul>
          <Pagination page={data.page} totalPages={data.total_pages} onChange={setPage} />
        </>
      )}
    </div>
  );
}
