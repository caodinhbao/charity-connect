import type { Metadata } from "next";

import { CampaignDetail } from "@/components/campaigns/CampaignDetail";
import { parseIdOrNotFound } from "@/lib/route";

export const metadata: Metadata = { title: "Chi tiết chiến dịch" };

export default async function CampaignPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const campaignId = parseIdOrNotFound(id);
  // Dữ liệu tải phía trình duyệt: Admin (có token) xem được cả bản nháp
  return <CampaignDetail id={campaignId} />;
}
