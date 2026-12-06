import type { Metadata } from "next";

import { NewCampaign } from "@/components/admin/campaigns/NewCampaign";
import { Container, PageHeader } from "@/components/layout/Container";

export const metadata: Metadata = { title: "Tạo chiến dịch – Quản trị" };

/** `?profile=<id>`: chọn sẵn hồ sơ (từ trang duyệt hồ sơ) */
export default async function NewCampaignPage({ searchParams }: { searchParams: Promise<{ profile?: string }> }) {
  const raw = (await searchParams).profile ?? "";
  const profileId = /^[0-9]{1,12}$/.test(raw) ? Number(raw) : undefined;
  return (
    <Container>
      <PageHeader title="Tạo chiến dịch" description="Chỉ tạo từ hồ sơ đã được duyệt." />
      <NewCampaign profileId={profileId} />
    </Container>
  );
}
