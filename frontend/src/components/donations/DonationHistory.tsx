"use client";

/**
 * S-D03 – Lịch sử quyên góp của tôi: tab Tiền + tab Hiện vật (FR-DON-12, AC-D05).
 * Tab nằm trên URL (?tab=in-kind) để link từ trang cam kết mở đúng tab.
 */

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";

import {
  Button,
  ButtonLink,
  EmptyState,
  ErrorAlert,
  Input,
  LoadingBlock,
  Pagination,
  StatusBadge,
  useToast,
} from "@/components/ui";
import { absoluteApiUrl } from "@/lib/api/client";
import { DELIVERY_METHODS, donationsApi, extOf, inKindApi, saveBlob, type Pledge } from "@/lib/api/donations";
import { cn } from "@/lib/cn";
import { formatDate, formatDateTime, formatVND } from "@/lib/format";
import { useFetch } from "@/lib/useFetch";

type Tab = "money" | "in-kind";

export function DonationHistory() {
  const router = useRouter();
  const pathname = usePathname();
  const tab: Tab = useSearchParams().get("tab") === "in-kind" ? "in-kind" : "money";

  const tabs: { id: Tab; label: string }[] = [
    { id: "money", label: "Quyên góp tiền" },
    { id: "in-kind", label: "Hiện vật" },
  ];

  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="Loại quyên góp" className="flex gap-1 border-b border-line">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={`panel-${t.id}`}
            onClick={() => router.replace(t.id === "money" ? pathname : `${pathname}?tab=${t.id}`, { scroll: false })}
            className={cn(
              "-mb-px border-b-2 px-4 py-2.5 text-sm font-medium",
              tab === t.id ? "border-brand-600 text-brand-700" : "border-transparent text-muted hover:text-ink",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === "money" ? <MoneyHistory /> : <PledgeHistory />}
      </div>
    </div>
  );
}

// --- Tiền ---------------------------------------------------------------------------

function MoneyHistory() {
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useFetch(`my-donations:${page}`, (s) => donationsApi.mine(page, s));

  if (error) return <ErrorAlert error={error} title="Không tải được lịch sử" onRetry={reload} />;
  if (!data) return <LoadingBlock />;
  if (data.total === 0) {
    return (
      <EmptyState icon="💝" title="Bạn chưa quyên góp lần nào"
                  action={<ButtonLink href="/campaigns">Xem các chiến dịch</ButtonLink>} />
    );
  }
  return (
    <div className="space-y-4">
      <ul aria-busy={loading || undefined} className="divide-y divide-line rounded-xl border border-line bg-surface">
        {data.items.map((d) => (
          <li key={d.id} className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 space-y-1">
              <Link href={`/campaigns/${d.campaign_id}`} className="block truncate font-medium text-ink hover:text-brand-700">
                {d.campaign_title ?? `Chiến dịch #${d.campaign_id}`}
              </Link>
              <p className="text-xs text-muted">
                #{d.id} · {formatDateTime(d.created_at)}
                {d.is_anonymous && " · Ẩn danh"}
              </p>
              {d.message && <p className="text-sm text-muted">“{d.message}”</p>}
            </div>
            <div className="flex items-center gap-3 sm:flex-col sm:items-end sm:gap-1">
              <p className="font-semibold text-brand-700">{formatVND(d.amount)}</p>
              <StatusBadge status={d.status} />
              {d.payment_url && (
                <a href={absoluteApiUrl(d.payment_url)} className="text-xs font-medium text-brand-700 hover:underline">
                  Tiếp tục thanh toán
                </a>
              )}
            </div>
          </li>
        ))}
      </ul>
      <Pagination page={data.page} totalPages={data.total_pages} onChange={setPage} />
    </div>
  );
}

// --- Hiện vật -------------------------------------------------------------------------

function PledgeHistory() {
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useFetch(`my-pledges:${page}`, (s) => inKindApi.mine(page, s));

  if (error) return <ErrorAlert error={error} title="Không tải được lịch sử" onRetry={reload} />;
  if (!data) return <LoadingBlock />;
  if (data.total === 0) {
    return (
      <EmptyState icon="📦" title="Bạn chưa cam kết hiện vật nào"
                  action={<ButtonLink href="/campaigns">Xem các chiến dịch</ButtonLink>} />
    );
  }
  return (
    <div className="space-y-4">
      <ul aria-busy={loading || undefined} className="divide-y divide-line rounded-xl border border-line bg-surface">
        {data.items.map((p) => <PledgeRow key={p.id} pledge={p} onChanged={reload} />)}
      </ul>
      <Pagination page={data.page} totalPages={data.total_pages} onChange={setPage} />
    </div>
  );
}

function PledgeRow({ pledge: p, onChanged }: { pledge: Pledge; onChanged: () => void }) {
  const toast = useToast();
  const [confirming, setConfirming] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const method = DELIVERY_METHODS.find((m) => m.value === p.delivery_method)?.label;

  async function cancel() {
    setBusy(true);
    try {
      await inKindApi.cancel(p.id, reason.trim());
      toast.success("Đã huỷ cam kết");
      onChanged();
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  }

  async function downloadProof() {
    try {
      const blob = await inKindApi.proof(p.id);
      saveBlob(blob, `minh-chung-ban-giao-${p.id}.${extOf(blob)}`);
    } catch (e) {
      toast.error(e);
    }
  }

  return (
    <li className="space-y-2 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <p className="font-medium text-ink">
            {p.quantity.toLocaleString("vi-VN")} {p.item_unit} {p.item_name}
            {p.received_quantity !== null && p.received_quantity !== p.quantity && (
              <span className="ml-1 text-sm font-normal text-muted">
                (thực nhận {p.received_quantity.toLocaleString("vi-VN")})
              </span>
            )}
          </p>
          <Link href={`/campaigns/${p.campaign_id}`} className="block truncate text-sm text-muted hover:text-brand-700">
            {p.campaign_title ?? `Chiến dịch #${p.campaign_id}`}
          </Link>
          <p className="text-xs text-muted">
            #{p.id} · {method} · dự kiến {formatDate(p.expected_date)}
          </p>
        </div>
        <StatusBadge status={p.status} />
      </div>

      {p.status === "pledged" && p.instructions && (
        <p className="rounded-lg bg-sky-50 p-3 text-sm text-sky-900">{p.instructions}</p>
      )}
      {p.status === "received" && p.received_at && (
        <p className="text-sm text-muted">Ban tổ chức đã nhận hàng lúc {formatDateTime(p.received_at)}.</p>
      )}
      {p.status === "delivered" && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
          <span>Đã trao cho người nhận{p.delivered_at && ` lúc ${formatDateTime(p.delivered_at)}`}.</span>
          {p.has_delivery_proof && (
            <button type="button" onClick={downloadProof} className="font-medium text-brand-700 hover:underline">
              Xem minh chứng bàn giao
            </button>
          )}
        </div>
      )}
      {p.status === "cancelled" && p.cancel_reason && (
        <p className="text-sm text-muted">Lý do huỷ: {p.cancel_reason}</p>
      )}

      {p.status === "pledged" &&
        (confirming ? (
          <div className="flex flex-col gap-2 rounded-lg border border-line p-3 sm:flex-row sm:items-center">
            <Input aria-label="Lý do huỷ (không bắt buộc)" placeholder="Lý do huỷ (không bắt buộc)"
                   maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
            <div className="flex shrink-0 gap-2">
              <Button variant="danger" size="sm" loading={busy} onClick={cancel}>Xác nhận huỷ</Button>
              <Button variant="ghost" size="sm" onClick={() => setConfirming(false)}>Không</Button>
            </div>
          </div>
        ) : (
          <Button variant="outline" size="sm" onClick={() => setConfirming(true)}>Huỷ cam kết</Button>
        ))}
    </li>
  );
}
