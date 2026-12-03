import { ButtonLink } from "@/components/ui";
import type { Campaign } from "@/lib/api/campaigns";

/**
 * Nút quyên góp trên trang chi tiết (chỉ hiện khi chiến dịch đang nhận quyên góp).
 * Chưa đăng nhập → trang đích tự chuyển sang /login?next=… rồi quay lại (QĐ1).
 */
export function DonateActions({ campaign }: { campaign: Campaign }) {
  return (
    <div className="space-y-2">
      <ButtonLink href={`/campaigns/${campaign.id}/donate`} block size="lg">
        Quyên góp tiền
      </ButtonLink>
      {campaign.needed_items.length > 0 && (
        <ButtonLink href={`/campaigns/${campaign.id}/pledge`} block variant="outline">
          Quyên góp hiện vật
        </ButtonLink>
      )}
    </div>
  );
}
