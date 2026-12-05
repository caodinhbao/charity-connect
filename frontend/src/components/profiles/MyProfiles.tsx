"use client";

/** C02 – "Hồ sơ của tôi": danh sách hồ sơ + trạng thái, lối vào tạo hồ sơ mới. */

import Link from "next/link";
import { useState } from "react";

import { ButtonLink, EmptyState, ErrorAlert, LoadingBlock, Pagination, StatusBadge } from "@/components/ui";
import { EDITABLE, profilesApi } from "@/lib/api/profiles";
import { formatDateTime } from "@/lib/format";
import { useFetch } from "@/lib/useFetch";

export function MyProfiles() {
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useFetch(`my-profiles:${page}`, (s) => profilesApi.mine(page, s));

  if (error) return <ErrorAlert error={error} title="Không tải được danh sách hồ sơ" onRetry={reload} />;
  if (!data) return <LoadingBlock label="Đang tải hồ sơ…" />;
  if (data.total === 0) {
    return (
      <EmptyState
        icon="📝"
        title="Bạn chưa có hồ sơ nào"
        description="Gửi hồ sơ hoàn cảnh kèm minh chứng để được xác minh và kết nối với các nhà hảo tâm."
        action={<ButtonLink href="/profiles/new">Tạo hồ sơ cần hỗ trợ</ButtonLink>}
      />
    );
  }
  return (
    <div className="space-y-4">
      <ul aria-busy={loading || undefined} className="space-y-3">
        {data.items.map((p) => (
          <li key={p.id} className="relative flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface p-4 hover:border-brand-300">
            <div className="min-w-0 space-y-1">
              <p className="font-medium text-ink">
                <Link href={`/profiles/${p.id}`} className="after:absolute after:inset-0 hover:text-brand-700">
                  Hồ sơ #{p.id}{p.full_name ? ` – ${p.full_name}` : ""}
                </Link>
              </p>
              <p className="text-xs text-muted">
                {p.submitted_at ? `Gửi lúc ${formatDateTime(p.submitted_at)}` : `Tạo lúc ${formatDateTime(p.created_at)}`}
                {" · "}Cập nhật {formatDateTime(p.updated_at)}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {EDITABLE.includes(p.status) && (
                <Link href={`/profiles/${p.id}/edit`} className="relative z-10 text-sm font-medium text-brand-700 hover:underline">
                  {p.status === "need_more_info" ? "Bổ sung" : "Sửa"}
                </Link>
              )}
              <StatusBadge status={p.status} />
            </div>
          </li>
        ))}
      </ul>
      <Pagination page={data.page} totalPages={data.total_pages} onChange={setPage} />
    </div>
  );
}
