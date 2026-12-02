"use client";

import { useState } from "react";

import { absoluteApiUrl } from "@/lib/api/client";
import { cn } from "@/lib/cn";

/** Ảnh bìa chiến dịch; chưa có ảnh / lỗi tải → khung màu thương hiệu (giữ đúng tỉ lệ, không nhảy layout) */
export function CampaignCover({
  url,
  title,
  className,
}: {
  url: string | null;
  title: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const show = url && !failed;
  return (
    <div className={cn("relative aspect-[16/9] overflow-hidden bg-brand-50", className)}>
      {show ? (
        // Ảnh từ API backend (khác origin, kích thước tuỳ ý) – dùng <img> thường
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={absoluteApiUrl(url)}
          alt={`Ảnh bìa: ${title}`}
          loading="lazy"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <div aria-hidden className="grid h-full w-full place-items-center text-4xl text-brand-300">
          ♥
        </div>
      )}
    </div>
  );
}
