import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { CampaignDetail } from "@/components/campaigns/CampaignDetail";

export const metadata: Metadata = { title: "Chi tiết chiến dịch" };

export default async function CampaignPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const campaignId = Number(id);
  if (!/^\d+$/.test(id) || !Number.isSafeInteger(campaignId) || campaignId < 1) notFound();
  // Dữ liệu tải phía trình duyệt: Admin (có token) xem được cả bản nháp
  return <CampaignDetail id={campaignId} />;
}
