"use client";

/**
 * S-C02 – Danh sách chiến dịch: tìm theo tên, lọc danh mục/khu vực/trạng thái, sắp xếp, phân trang.
 * Bộ lọc nằm trên URL (?q=&category=…&page=) → chia sẻ link, nút Back giữ đúng kết quả.
 */

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";

import {
  Button,
  EmptyState,
  ErrorAlert,
  Input,
  LoadingBlock,
  Pagination,
  Select,
} from "@/components/ui";
import {
  campaignQueryString,
  campaignsApi,
  parseCampaignQuery,
  SORT_OPTIONS,
} from "@/lib/api/campaigns";
import { useFetch } from "@/lib/useFetch";
import { CampaignCard } from "./CampaignCard";

export const PAGE_SIZE = 12;

type Query = ReturnType<typeof parseCampaignQuery>;

export function CampaignBrowser() {
  const router = useRouter();
  const pathname = usePathname();
  const query = parseCampaignQuery(useSearchParams());
  const qs = campaignQueryString(query);

  const [search, setSearch] = useState(query.q);
  // Đồng bộ ô tìm kiếm khi URL đổi (Back/Forward, bấm "Xoá bộ lọc")
  useEffect(() => setSearch(query.q), [query.q]);

  const list = useFetch(`campaigns?${qs}`, (signal) =>
    campaignsApi.list({ ...query, page_size: PAGE_SIZE }, signal),
  );
  const options = useFetch("campaign-filters", (signal) => campaignsApi.filters(signal));

  function update(changes: Partial<Query>, { resetPage = true } = {}) {
    const next = campaignQueryString({ ...query, ...(resetPage ? { page: 1 } : {}), ...changes });
    router.push(next ? `${pathname}?${next}` : pathname, { scroll: !resetPage });
  }

  function onSearch(e: FormEvent) {
    e.preventDefault();
    update({ q: search });
  }

  const hasFilter = Boolean(query.q || query.category || query.region || query.status);
  const page = list.data;

  return (
    <div className="space-y-6">
      <form
        role="search"
        aria-label="Tìm và lọc chiến dịch"
        onSubmit={onSearch}
        className="grid gap-3 rounded-xl border border-line bg-surface p-4 sm:grid-cols-2 lg:grid-cols-6"
      >
        <div className="flex gap-2 sm:col-span-2 lg:col-span-2">
          <Input
            type="search"
            name="q"
            aria-label="Tìm theo tên chiến dịch"
            placeholder="Tìm theo tên chiến dịch…"
            maxLength={100}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <Button type="submit" className="shrink-0">Tìm</Button>
        </div>
        <Select
          aria-label="Danh mục"
          value={query.category}
          onChange={(e) => update({ category: e.target.value })}
        >
          <option value="">Tất cả danh mục</option>
          {options.data?.categories.map((c) => <option key={c} value={c}>{c}</option>)}
          {query.category && !options.data?.categories.includes(query.category) && (
            <option value={query.category}>{query.category}</option>
          )}
        </Select>
        <Select
          aria-label="Khu vực"
          value={query.region}
          onChange={(e) => update({ region: e.target.value })}
        >
          <option value="">Tất cả khu vực</option>
          {options.data?.regions.map((r) => <option key={r} value={r}>{r}</option>)}
          {query.region && !options.data?.regions.includes(query.region) && (
            <option value={query.region}>{query.region}</option>
          )}
        </Select>
        <Select
          aria-label="Trạng thái"
          value={query.status}
          onChange={(e) => update({ status: e.target.value as Query["status"] })}
        >
          <option value="">Mọi trạng thái</option>
          <option value="published">Đang gây quỹ</option>
          <option value="closed">Đã kết thúc</option>
        </Select>
        <Select
          aria-label="Sắp xếp"
          value={query.sort}
          onChange={(e) => update({ sort: e.target.value as Query["sort"] })}
        >
          {SORT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </Select>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
        <p aria-live="polite">
          {page && !list.loading && `${page.total.toLocaleString("vi-VN")} chiến dịch`}
        </p>
        {hasFilter && (
          <button
            type="button"
            onClick={() => router.push(pathname)}
            className="font-medium text-brand-700 hover:underline"
          >
            Xoá bộ lọc
          </button>
        )}
      </div>

      {list.error ? (
        <ErrorAlert error={list.error} title="Không tải được danh sách chiến dịch" onRetry={list.reload} />
      ) : list.loading && !page ? (
        <LoadingBlock label="Đang tải chiến dịch…" />
      ) : page && page.items.length === 0 ? (
        <EmptyState
          icon="🔍"
          title={hasFilter ? "Không có chiến dịch phù hợp" : "Chưa có chiến dịch nào"}
          description={hasFilter ? "Thử đổi từ khoá hoặc bỏ bớt bộ lọc." : "Các chiến dịch sẽ xuất hiện ở đây khi được công khai."}
        />
      ) : page ? (
        <>
          <ul
            aria-busy={list.loading || undefined}
            className={
              "grid gap-4 sm:grid-cols-2 lg:grid-cols-3 " + (list.loading ? "opacity-60 transition-opacity" : "")
            }
          >
            {page.items.map((c) => (
              <li key={c.id} className="flex">
                <CampaignCard campaign={c} />
              </li>
            ))}
          </ul>
          <Pagination
            page={page.page}
            totalPages={page.total_pages}
            onChange={(p) => update({ page: p }, { resetPage: false })}
          />
        </>
      ) : null}
    </div>
  );
}
