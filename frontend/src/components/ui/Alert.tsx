import type { ReactNode } from "react";

import { isApiError } from "@/lib/api/client";
import { cn } from "@/lib/cn";

type Tone = "info" | "success" | "warning" | "error";

const TONES: Record<Tone, { box: string; icon: string }> = {
  info: { box: "border-sky-200 bg-sky-50 text-sky-900", icon: "ℹ" },
  success: { box: "border-emerald-200 bg-emerald-50 text-emerald-900", icon: "✓" },
  warning: { box: "border-amber-200 bg-amber-50 text-amber-900", icon: "!" },
  error: { box: "border-red-200 bg-red-50 text-red-900", icon: "✕" },
};

interface AlertProps {
  tone?: Tone;
  title?: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}

export function Alert({ tone = "info", title, children, action, className }: AlertProps) {
  const { box, icon } = TONES[tone];
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn("flex gap-3 rounded-lg border p-3 text-sm sm:p-4", box, className)}
    >
      <span aria-hidden className="mt-0.5 font-bold">{icon}</span>
      <div className="min-w-0 flex-1 space-y-1">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className="break-words">{children}</div>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

/** Hiện lỗi bất kỳ (ApiError hoặc lỗi khác) bằng câu tiếng Việt; không lộ chi tiết kỹ thuật */
export function ErrorAlert({
  error,
  title = "Có lỗi xảy ra",
  onRetry,
  className,
}: {
  error: unknown;
  title?: string;
  onRetry?: () => void;
  className?: string;
}) {
  if (!error) return null;
  const message = isApiError(error) ? error.message : "Đã có lỗi không mong muốn. Vui lòng thử lại.";
  return (
    <Alert
      tone="error"
      title={title}
      className={className}
      action={
        onRetry && (
          <button type="button" onClick={onRetry}
                  className="text-sm font-medium underline underline-offset-2">
            Thử lại
          </button>
        )
      }
    >
      {message}
    </Alert>
  );
}
