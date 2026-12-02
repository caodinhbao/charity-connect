"use client";

import { Button } from "@/components/ui";
import type { Campaign } from "@/lib/api/campaigns";

/**
 * Nút quyên góp trên trang chi tiết (chỉ hiện khi chiến dịch đang nhận quyên góp).
 * D03 thay bằng form quyên góp tiền (S-D01) và form cam kết hiện vật (S-D06):
 * chưa đăng nhập → /login?next=… (QĐ1).
 */
export function DonateActions({ campaign }: { campaign: Campaign }) {
  const hasItems = campaign.needed_items.length > 0;
  return (
    <div className="space-y-2">
      <Button block size="lg" disabled title="Đang hoàn thiện (D03)">
        Quyên góp tiền
      </Button>
      {hasItems && (
        <Button block variant="outline" disabled title="Đang hoàn thiện (D03)">
          Quyên góp hiện vật
        </Button>
      )}
      <p className="text-center text-xs text-muted">Chức năng quyên góp sắp ra mắt.</p>
    </div>
  );
}
