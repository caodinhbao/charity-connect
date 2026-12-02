import { cn } from "@/lib/cn";
import { formatPercent } from "@/lib/format";

/**
 * Thanh tiến độ gây quỹ. `percent` có thể > 100 (QĐ3b): thanh đầy, chữ vẫn hiện số thật.
 */
export function ProgressBar({
  percent,
  showLabel = true,
  className,
}: {
  percent: number;
  showLabel?: boolean;
  className?: string;
}) {
  const width = Math.max(0, Math.min(percent, 100));
  const over = percent >= 100;
  return (
    <div className={cn("space-y-1", className)}>
      <div
        role="progressbar"
        aria-valuenow={Math.round(percent)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Tiến độ gây quỹ"
        className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200"
      >
        <div
          className={cn("h-full rounded-full transition-all", over ? "bg-emerald-500" : "bg-brand-600")}
          style={{ width: `${width}%` }}
        />
      </div>
      {showLabel && (
        <p className={cn("text-xs font-medium", over ? "text-emerald-700" : "text-muted")}>
          {formatPercent(percent)}
          {over && " · Đã đạt mục tiêu"}
        </p>
      )}
    </div>
  );
}
