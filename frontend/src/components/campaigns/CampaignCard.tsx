import Link from "next/link";

import { Badge, ProgressBar, StatusBadge } from "@/components/ui";
import { deadlineLabel, type Campaign } from "@/lib/api/campaigns";
import { formatVND } from "@/lib/format";
import { CampaignCover } from "./CampaignCover";

/** Thẻ chiến dịch trong danh sách / trang chủ – cả thẻ bấm được */
export function CampaignCard({ campaign: c }: { campaign: Campaign }) {
  return (
    <article className="group relative flex w-full flex-col overflow-hidden rounded-xl border border-line bg-surface shadow-sm transition-shadow hover:shadow-md">
      <CampaignCover url={c.cover_url} title={c.title} />
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <StatusBadge status={c.status} />
          {c.is_featured && <Badge tone="warning">Nổi bật</Badge>}
          {c.category && <Badge>{c.category}</Badge>}
        </div>
        <h2 className="line-clamp-2 font-semibold text-ink group-hover:text-brand-700">
          <Link href={`/campaigns/${c.id}`} className="after:absolute after:inset-0">
            {c.title}
          </Link>
        </h2>
        {c.region && <p className="text-xs text-muted">📍 {c.region}</p>}

        <div className="mt-auto space-y-2">
          <ProgressBar percent={c.progress_percent} />
          <div className="flex items-end justify-between gap-2 text-sm">
            <p>
              <span className="font-semibold text-brand-700">{formatVND(c.raised_amount)}</span>
              <span className="block text-xs text-muted">/ {formatVND(c.goal_amount)}</span>
            </p>
            <p className="text-right text-xs text-muted">{deadlineLabel(c)}</p>
          </div>
        </div>
      </div>
    </article>
  );
}
