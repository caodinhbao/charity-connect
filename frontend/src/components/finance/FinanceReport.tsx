"use client";

/**
 * D05 – Báo cáo tài chính công khai (UC04, WF06).
 * Bộ lọc (chiến dịch, khoảng ngày, loại) nằm trên URL → chia sẻ link, nút Back giữ đúng kết quả.
 * Tổng thu chỉ tính giao dịch đã xác nhận; chứng từ chỉ hiện khi được phép công khai.
 */

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";

import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  ErrorAlert,
  FormField,
  Input,
  LoadingBlock,
  Pagination,
  ProgressBar,
  Select,
  StatusBadge,
} from "@/components/ui";
import { absoluteApiUrl } from "@/lib/api/client";
import {
  financeApi,
  financeQueryString,
  parseFinanceFilter,
  validateRange,
  type CampaignFinance,
  type FinanceFilter,
  type FinanceSummary,
  type LedgerEntry,
} from "@/lib/api/finance";
import { cn } from "@/lib/cn";
import { formatDate, formatVND } from "@/lib/format";
import { useFetch } from "@/lib/useFetch";

export function FinanceReport() {
  const router = useRouter();
  const pathname = usePathname();
  const filter = parseFinanceFilter(useSearchParams());
  const qs = financeQueryString(filter);

  // Ô nhập của form – chỉ áp dụng khi bấm "Áp dụng bộ lọc"
  const [draft, setDraft] = useState(filter);
  const [rangeError, setRangeError] = useState<string | null>(null);
  useEffect(() => setDraft(filter), [qs]); // eslint-disable-line react-hooks/exhaustive-deps

  const campaigns = useFetch("finance-campaigns", (s) => financeApi.campaigns(s));
  const summaryKey = financeQueryString({ ...filter, type: "", page: 1 });
  const summary = useFetch(`finance-summary?${summaryKey}`, (s) => financeApi.summary(filter, s));
  const ledger = useFetch(`finance-ledger?${qs}`, (s) => financeApi.ledger(filter, s));

  function go(next: Partial<FinanceFilter>, { scroll = true } = {}) {
    const q = financeQueryString({ ...filter, page: 1, ...next });
    router.push(q ? `${pathname}?${q}` : pathname, { scroll });
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const error = validateRange(draft.from, draft.to);
    setRangeError(error);
    if (!error) go({ campaign: draft.campaign, from: draft.from, to: draft.to, type: draft.type });
  }

  const hasFilter = Boolean(filter.campaign || filter.from || filter.to || filter.type);

  return (
    <div className="space-y-6">
      <form
        aria-label="Bộ lọc báo cáo"
        onSubmit={onSubmit}
        className="grid gap-3 rounded-xl border border-line bg-surface p-4 sm:grid-cols-2 lg:grid-cols-5 lg:items-end"
      >
        <FormField label="Chiến dịch" className="sm:col-span-2 lg:col-span-2">
          <Select
            value={draft.campaign ?? ""}
            onChange={(e) => setDraft({ ...draft, campaign: Number(e.target.value) || null })}
          >
            <option value="">Tất cả chiến dịch</option>
            {campaigns.data?.items.map((c) => (
              <option key={c.campaign.id} value={c.campaign.id}>{c.campaign.title}</option>
            ))}
            {draft.campaign && !campaigns.data?.items.some((c) => c.campaign.id === draft.campaign) && (
              <option value={draft.campaign}>Chiến dịch #{draft.campaign}</option>
            )}
          </Select>
        </FormField>
        <FormField label="Từ ngày" error={rangeError ?? undefined}>
          <Input type="date" value={draft.from} onChange={(e) => setDraft({ ...draft, from: e.target.value })} />
        </FormField>
        <FormField label="Đến ngày">
          <Input type="date" value={draft.to} onChange={(e) => setDraft({ ...draft, to: e.target.value })} />
        </FormField>
        <FormField label="Loại">
          <Select
            value={draft.type}
            onChange={(e) => setDraft({ ...draft, type: e.target.value as FinanceFilter["type"] })}
          >
            <option value="">Thu và chi</option>
            <option value="income">Chỉ khoản thu</option>
            <option value="expense">Chỉ khoản chi</option>
          </Select>
        </FormField>
        <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-5">
          <Button type="submit">Áp dụng bộ lọc</Button>
          {hasFilter && (
            <button
              type="button"
              onClick={() => { setRangeError(null); router.push(pathname); }}
              className="text-sm font-medium text-brand-700 hover:underline"
            >
              Xoá bộ lọc
            </button>
          )}
        </div>
      </form>

      {summary.error ? (
        <ErrorAlert error={summary.error} title="Không tải được số liệu tổng" onRetry={summary.reload} />
      ) : summary.data ? (
        <SummaryCards summary={summary.data} />
      ) : (
        <LoadingBlock label="Đang tải số liệu…" />
      )}

      <Card>
        <CardHeader
          title="Danh sách thu chi công khai"
          description="Mã GD là mã giao dịch quyên góp (đối chiếu trong Lịch sử quyên góp của bạn); mã CHI là khoản chi."
        />
        <LedgerTable state={ledger} onPage={(p) => go({ page: p }, { scroll: false })} filtered={hasFilter} />
      </Card>

      <Card>
        <CardHeader title="Tiến độ và thu chi theo chiến dịch" />
        <CardBody>
          <CampaignProgress
            state={campaigns}
            selected={filter.campaign}
            onSelect={(id) => go({ campaign: id })}
          />
        </CardBody>
      </Card>

      <ul className="space-y-1 text-xs text-muted">
        <li>• Tổng thu chỉ cộng các khoản quyên góp đã được cổng thanh toán xác nhận. Giao dịch đang xử lý hoặc thất bại không được tính.</li>
        <li>• Khoản chi được ghi nhận kèm chứng từ, không sửa/xoá; khoản ghi sai được huỷ có lý do và không tính vào tổng chi.</li>
        <li>• Chứng từ chỉ hiển thị khi được phép công khai. Thông tin cá nhân của người nhận hỗ trợ luôn được bảo vệ.</li>
      </ul>
    </div>
  );
}

// --- Số liệu tổng ----------------------------------------------------------------------------

function SummaryCards({ summary: s }: { summary: FinanceSummary }) {
  const range = s.date_from || s.date_to
    ? `${s.date_from ? formatDate(s.date_from) : "…"} – ${s.date_to ? formatDate(s.date_to) : "nay"}`
    : null;
  return (
    <section aria-label="Số liệu tổng" className="space-y-3">
      {(s.campaign || range) && (
        <p className="text-sm text-muted">
          {s.campaign ? <>Chiến dịch <strong className="text-ink">{s.campaign.title}</strong></> : "Tất cả chiến dịch"}
          {range && <> · {range}</>}
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Tổng thu đã xác nhận" value={s.total_income} note={`${s.income_count} khoản quyên góp`} tone="text-emerald-700" />
        <Stat label="Tổng chi đã ghi nhận" value={s.total_expense} note={`${s.expense_count} khoản chi`} tone="text-red-700" />
        <Stat label="Số dư theo báo cáo" value={s.balance} note="Tổng thu − tổng chi" tone="text-brand-700" />
      </div>
      {s.campaign && (
        <Card>
          <CardBody className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-muted">
                Tiến độ gây quỹ: <strong className="text-ink">{formatVND(s.campaign.raised_amount)}</strong>
                {" / "}{formatVND(s.campaign.goal_amount)}
              </p>
              <Link href={`/campaigns/${s.campaign.id}`} className="text-sm font-medium text-brand-700 hover:underline">
                Xem chiến dịch →
              </Link>
            </div>
            <ProgressBar percent={s.campaign.progress_percent} />
          </CardBody>
        </Card>
      )}
    </section>
  );
}

function Stat({ label, value, note, tone }: { label: string; value: number; note: string; tone: string }) {
  return (
    <Card>
      <CardBody className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</p>
        <p className={cn("text-2xl font-bold", tone)}>{formatVND(value)}</p>
        <p className="text-xs text-muted">{note}</p>
      </CardBody>
    </Card>
  );
}

// --- Danh sách thu chi -----------------------------------------------------------------------

type FetchOf<T> = { data: T | undefined; error: unknown; loading: boolean; reload: () => void };

function LedgerTable({
  state,
  onPage,
  filtered,
}: {
  state: FetchOf<{ items: LedgerEntry[]; total: number; page: number; total_pages: number }>;
  onPage: (page: number) => void;
  filtered: boolean;
}) {
  const page = state.data;
  if (state.error) {
    return (
      <CardBody>
        <ErrorAlert error={state.error} title="Không tải được danh sách thu chi" onRetry={state.reload} />
      </CardBody>
    );
  }
  if (!page) return <LoadingBlock label="Đang tải danh sách…" />;
  if (page.items.length === 0) {
    return (
      <EmptyState
        title={filtered ? "Không có khoản thu chi phù hợp" : "Chưa có khoản thu chi nào"}
        description={filtered ? "Thử đổi chiến dịch hoặc khoảng thời gian." : "Các khoản đã xác nhận sẽ hiện ở đây."}
      />
    );
  }
  return (
    <div className="space-y-4 pb-4">
      {/* Điện thoại: dạng thẻ – số tiền và chứng từ luôn trong màn hình (NFR-USA-01) */}
      <ul aria-label="Danh sách thu chi" className={cn("divide-y divide-line sm:hidden", state.loading && "opacity-60")}>
        {page.items.map((r) => <LedgerCard key={r.ref} row={r} />)}
      </ul>
      <div className="hidden overflow-x-auto sm:block">
        <table aria-busy={state.loading || undefined} className={cn("w-full min-w-[640px] text-sm", state.loading && "opacity-60")}>
          <thead>
            <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
              <th scope="col" className="px-4 py-2 font-semibold sm:px-6">Ngày</th>
              <th scope="col" className="px-2 py-2 font-semibold">Loại</th>
              <th scope="col" className="px-2 py-2 font-semibold">Nội dung</th>
              <th scope="col" className="px-2 py-2 text-right font-semibold">Số tiền</th>
              <th scope="col" className="px-4 py-2 font-semibold sm:px-6">Chứng từ</th>
            </tr>
          </thead>
          <tbody>
            {page.items.map((r) => <LedgerRow key={r.ref} row={r} />)}
          </tbody>
        </table>
      </div>
      <p className="px-4 text-xs text-muted sm:px-6">{page.total.toLocaleString("vi-VN")} khoản</p>
      <Pagination page={page.page} totalPages={page.total_pages} onChange={onPage} />
    </div>
  );
}

function Amount({ row: r }: { row: LedgerEntry }) {
  const income = r.type === "income";
  return (
    <span className={cn("whitespace-nowrap font-semibold", income ? "text-emerald-700" : "text-red-700")}>
      {income ? "+" : "−"}{formatVND(r.amount)}
    </span>
  );
}

function Receipt({ row: r }: { row: LedgerEntry }) {
  if (r.receipt_url) {
    return (
      <a
        href={absoluteApiUrl(r.receipt_url)}
        className="font-medium text-brand-700 hover:underline"
        aria-label={`Xem chứng từ ${r.ref}`}
      >
        Xem
      </a>
    );
  }
  return <span className="text-xs text-muted">{r.type === "income" ? "—" : "Không công khai"}</span>;
}

function Meta({ row: r }: { row: LedgerEntry }) {
  return (
    <p className="mt-0.5 text-xs text-muted">
      <span className="font-mono">{r.ref}</span>
      {r.payee && <> · Đơn vị nhận: {r.payee}</>}
      {" · "}
      <Link href={`/campaigns/${r.campaign_id}`} className="hover:text-brand-700 hover:underline">
        {r.campaign_title}
      </Link>
    </p>
  );
}

function LedgerCard({ row: r }: { row: LedgerEntry }) {
  const income = r.type === "income";
  return (
    <li className="space-y-1 px-4 py-3 text-sm">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2">
          <Badge tone={income ? "success" : "danger"}>{income ? "Thu" : "Chi"}</Badge>
          <span className="text-muted">{formatDate(r.date)}</span>
        </span>
        <Amount row={r} />
      </div>
      <p className="break-words text-ink">{r.description}</p>
      <Meta row={r} />
      {!income && <p className="text-xs">Chứng từ: <Receipt row={r} /></p>}
    </li>
  );
}

function LedgerRow({ row: r }: { row: LedgerEntry }) {
  const income = r.type === "income";
  return (
    <tr className="border-b border-line align-top last:border-0">
      <td className="whitespace-nowrap px-4 py-3 sm:px-6">{formatDate(r.date)}</td>
      <td className="px-2 py-3">
        <Badge tone={income ? "success" : "danger"}>{income ? "Thu" : "Chi"}</Badge>
      </td>
      <td className="px-2 py-3">
        <p className="text-ink">{r.description}</p>
        <Meta row={r} />
      </td>
      <td className="px-2 py-3 text-right"><Amount row={r} /></td>
      <td className="whitespace-nowrap px-4 py-3 sm:px-6"><Receipt row={r} /></td>
    </tr>
  );
}

// --- Theo chiến dịch -------------------------------------------------------------------------

function CampaignProgress({
  state,
  selected,
  onSelect,
}: {
  state: FetchOf<{ items: CampaignFinance[] }>;
  selected: number | null;
  onSelect: (id: number) => void;
}) {
  if (state.error) {
    return <ErrorAlert error={state.error} title="Không tải được thu chi theo chiến dịch" onRetry={state.reload} />;
  }
  if (!state.data) return <LoadingBlock label="Đang tải…" />;
  if (state.data.items.length === 0) {
    return <EmptyState title="Chưa có chiến dịch công khai" />;
  }
  return (
    <ul className="divide-y divide-line">
      {state.data.items.map((row) => (
        <li key={row.campaign.id} className={cn("space-y-2 py-4 first:pt-0 last:pb-0", selected === row.campaign.id && "rounded-lg bg-brand-50 px-3")}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <StatusBadge status={row.campaign.status} />
              <Link href={`/campaigns/${row.campaign.id}`} className="truncate font-medium text-ink hover:text-brand-700 hover:underline">
                {row.campaign.title}
              </Link>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => onSelect(row.campaign.id)}
              aria-label={`Xem thu chi: ${row.campaign.title}`}
            >
              Xem thu chi
            </Button>
          </div>
          <ProgressBar percent={row.campaign.progress_percent} />
          <dl className="grid grid-cols-3 gap-2 text-xs">
            <div><dt className="text-muted">Đã thu</dt><dd className="font-semibold text-emerald-700">{formatVND(row.total_income)}</dd></div>
            <div><dt className="text-muted">Đã chi</dt><dd className="font-semibold text-red-700">{formatVND(row.total_expense)}</dd></div>
            <div><dt className="text-muted">Số dư</dt><dd className="font-semibold text-ink">{formatVND(row.balance)}</dd></div>
          </dl>
          <p className="text-xs text-muted">Mục tiêu {formatVND(row.campaign.goal_amount)}</p>
        </li>
      ))}
    </ul>
  );
}
