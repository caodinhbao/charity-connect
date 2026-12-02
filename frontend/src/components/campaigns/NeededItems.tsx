import { EmptyState } from "@/components/ui";
import type { NeededItem } from "@/lib/api/campaigns";
import { cn } from "@/lib/cn";

/**
 * Hiện vật cần + tiến độ (FR-CAM-08, BR-D08): tách rõ "đã cam kết" và "đã nhận".
 * Thanh: phần đậm = đã nhận, phần nhạt = đã cam kết nhưng chưa nhận.
 */
export function NeededItems({ items }: { items: NeededItem[] }) {
  if (items.length === 0) {
    return <EmptyState icon="📦" title="Chiến dịch không nhận hiện vật" />;
  }
  return (
    <ul className="divide-y divide-line">
      {items.map((i) => {
        const received = pct(i.received_quantity, i.quantity);
        const pledgedOnly = Math.max(pct(Math.max(i.pledged_quantity, i.received_quantity), i.quantity) - received, 0);
        return (
          <li key={i.id} className="space-y-2 py-3 first:pt-0 last:pb-0">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <p className="font-medium text-ink">{i.name}</p>
              <p className="text-sm text-muted">
                Cần <strong className="text-ink">{fmt(i.quantity)}</strong> {i.unit}
              </p>
            </div>
            <div
              className="flex h-2 w-full overflow-hidden rounded-full bg-slate-200"
              role="img"
              aria-label={`${i.name}: đã nhận ${i.received_quantity}, đã cam kết ${i.pledged_quantity} trên ${i.quantity} ${i.unit}`}
            >
              <div className="h-full bg-brand-600" style={{ width: `${received}%` }} />
              <div className="h-full bg-brand-300" style={{ width: `${pledgedOnly}%` }} />
            </div>
            <dl className="grid grid-cols-3 gap-2 text-xs">
              <Stat label="Đã cam kết" value={i.pledged_quantity} unit={i.unit} className="text-brand-700/80" />
              <Stat label="Đã nhận" value={i.received_quantity} unit={i.unit} className="text-brand-700" />
              <Stat
                label="Còn thiếu"
                value={i.remaining_quantity}
                unit={i.unit}
                className={i.remaining_quantity === 0 ? "text-emerald-700" : "text-ink"}
              />
            </dl>
          </li>
        );
      })}
    </ul>
  );
}

function Stat({ label, value, unit, className }: { label: string; value: number; unit: string; className?: string }) {
  return (
    <div>
      <dt className="text-muted">{label}</dt>
      <dd className={cn("font-semibold", className)}>
        {fmt(value)} {unit}
      </dd>
    </div>
  );
}

function pct(value: number, total: number) {
  return total > 0 ? Math.min((value / total) * 100, 100) : 0;
}

function fmt(n: number) {
  return n.toLocaleString("vi-VN");
}
