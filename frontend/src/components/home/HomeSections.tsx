"use client";

/** S-C01 – Phần dữ liệu trên trang chủ: số liệu tổng + chiến dịch nổi bật (FR-CAM-09). */

import { CampaignCard } from "@/components/campaigns/CampaignCard";
import { ButtonLink, EmptyState, ErrorAlert } from "@/components/ui";
import { campaignsApi } from "@/lib/api/campaigns";
import { formatVND, formatVNDShort } from "@/lib/format";
import { useFetch } from "@/lib/useFetch";

export function HomeStats() {
  const { data, error } = useFetch("home-stats", (s) => campaignsApi.stats(s));
  // Số liệu là phần phụ: lỗi thì ẩn, không làm hỏng trang chủ
  if (error) return null;

  const items = [
    {
      label: "Đã quyên góp (đã xác nhận)",
      value: data ? formatVNDShort(data.total_raised) : null,
      title: data ? formatVND(data.total_raised) : undefined,
    },
    { label: "Chiến dịch đã công khai", value: data?.campaigns.toLocaleString("vi-VN") },
    { label: "Đang nhận quyên góp", value: data?.active_campaigns.toLocaleString("vi-VN") },
    { label: "Hiện vật đã nhận", value: data?.items_received.toLocaleString("vi-VN") },
  ];

  return (
    <section aria-label="Số liệu tổng" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {items.map((s) => (
        <div key={s.label} className="rounded-xl border border-line bg-surface p-4">
          {s.value ? (
            <p className="text-2xl font-bold text-brand-700" title={s.title}>{s.value}</p>
          ) : (
            <span aria-hidden className="block h-8 w-20 animate-pulse rounded bg-canvas" />
          )}
          <p className="mt-1 text-sm text-muted">{s.label}</p>
        </div>
      ))}
    </section>
  );
}

export function FeaturedCampaigns() {
  const { data, error, reload } = useFetch("home-featured", (s) => campaignsApi.featured(s));

  return (
    <section aria-labelledby="featured" className="space-y-4">
      <div className="flex items-end justify-between gap-3">
        <h2 id="featured" className="text-xl font-semibold">Chiến dịch nổi bật</h2>
        <ButtonLink href="/campaigns" variant="ghost" size="sm">Xem tất cả →</ButtonLink>
      </div>
      {error ? (
        <ErrorAlert error={error} title="Không tải được chiến dịch" onRetry={reload} />
      ) : !data ? (
        <ul aria-busy className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <li key={i} aria-hidden className="h-80 animate-pulse rounded-xl border border-line bg-surface" />
          ))}
        </ul>
      ) : data.length === 0 ? (
        <EmptyState icon="🌱" title="Chưa có chiến dịch đang gây quỹ"
                    description="Các chiến dịch mới sẽ xuất hiện ở đây khi được công khai." />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {data.map((c) => (
            <li key={c.id} className="flex"><CampaignCard campaign={c} /></li>
          ))}
        </ul>
      )}
    </section>
  );
}
