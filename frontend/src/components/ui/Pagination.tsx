"use client";

import { cn } from "@/lib/cn";

/** Danh sách số trang có dấu "…": [1, "…", 4, 5, 6, "…", 10] */
export function pageItems(current: number, total: number): Array<number | "…"> {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const pages = new Set([1, total, current - 1, current, current + 1]);
  const sorted = [...pages].filter((p) => p >= 1 && p <= total).sort((a, b) => a - b);
  const result: Array<number | "…"> = [];
  sorted.forEach((p, i) => {
    if (i > 0 && p - sorted[i - 1] > 1) result.push("…");
    result.push(p);
  });
  return result;
}

/** Dùng với `Page<T>` của API: <Pagination page={data.page} totalPages={data.total_pages} … /> */
export function Pagination({
  page,
  totalPages,
  onChange,
  className,
}: {
  page: number;
  totalPages: number;
  onChange: (page: number) => void;
  className?: string;
}) {
  if (totalPages <= 1) return null;
  const btn =
    "inline-flex h-9 min-w-9 items-center justify-center rounded-lg px-2 text-sm transition-colors " +
    "disabled:cursor-not-allowed disabled:opacity-40";

  return (
    <nav aria-label="Phân trang" className={cn("flex items-center justify-center gap-1", className)}>
      <button type="button" className={cn(btn, "hover:bg-slate-100")}
              disabled={page <= 1} onClick={() => onChange(page - 1)} aria-label="Trang trước">
        ‹
      </button>
      {/* Mobile: chỉ hiện "3 / 10" cho gọn */}
      <span className="px-2 text-sm text-muted sm:hidden">{page} / {totalPages}</span>
      <div className="hidden items-center gap-1 sm:flex">
        {pageItems(page, totalPages).map((p, i) =>
          p === "…" ? (
            <span key={`gap-${i}`} className="px-1 text-muted">…</span>
          ) : (
            <button key={p} type="button" onClick={() => onChange(p)}
                    aria-current={p === page ? "page" : undefined}
                    className={cn(btn, p === page ? "bg-brand-600 text-white" : "hover:bg-slate-100")}>
              {p}
            </button>
          ),
        )}
      </div>
      <button type="button" className={cn(btn, "hover:bg-slate-100")}
              disabled={page >= totalPages} onClick={() => onChange(page + 1)} aria-label="Trang sau">
        ›
      </button>
    </nav>
  );
}
