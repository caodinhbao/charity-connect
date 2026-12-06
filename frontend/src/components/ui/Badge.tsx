import type { ReactNode } from "react";

import { cn } from "@/lib/cn";

type Tone = "neutral" | "brand" | "success" | "warning" | "danger" | "info";

const TONES: Record<Tone, string> = {
  neutral: "bg-slate-100 text-slate-700",
  brand: "bg-brand-100 text-brand-800",
  success: "bg-emerald-100 text-emerald-800",
  warning: "bg-amber-100 text-amber-800",
  danger: "bg-red-100 text-red-800",
  info: "bg-sky-100 text-sky-800",
};

export function Badge({
  tone = "neutral",
  children,
  className,
}: {
  tone?: Tone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap",
        TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

/**
 * Nhãn tiếng Việt + màu cho mọi trạng thái trong hệ thống (khớp giá trị backend).
 * Thêm trạng thái mới ở đây để mọi trang hiển thị thống nhất.
 */
export const STATUS: Record<string, { label: string; tone: Tone }> = {
  // Hồ sơ (profiles)
  draft: { label: "Bản nháp", tone: "neutral" },
  submitted: { label: "Chờ xác minh", tone: "info" },
  need_more_info: { label: "Cần bổ sung", tone: "warning" },
  approved: { label: "Đã duyệt", tone: "success" },
  rejected: { label: "Bị từ chối", tone: "danger" },
  // Chiến dịch (campaigns) – "draft" dùng chung nhãn ở trên
  published: { label: "Đang gây quỹ", tone: "brand" },
  closed: { label: "Đã kết thúc", tone: "neutral" },
  // Quyên góp tiền (donations)
  pending: { label: "Đang xử lý", tone: "warning" },
  confirmed: { label: "Thành công", tone: "success" },
  failed: { label: "Thất bại", tone: "danger" },
  // Hiện vật (in-kind)
  pledged: { label: "Đã cam kết", tone: "info" },
  received: { label: "Đã tiếp nhận", tone: "brand" },
  delivered: { label: "Đã bàn giao", tone: "success" },
  cancelled: { label: "Đã huỷ", tone: "neutral" },
  // Khoản chi (finance)
  recorded: { label: "Đã ghi nhận", tone: "success" },
  voided: { label: "Đã huỷ", tone: "danger" },
};

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  const s = STATUS[status] ?? { label: status, tone: "neutral" as Tone };
  return <Badge tone={s.tone} className={className}>{s.label}</Badge>;
}
