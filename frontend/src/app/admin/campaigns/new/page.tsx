import type { Metadata } from "next";

import { NewCampaign } from "@/components/admin/campaigns/NewCampaign";
import { Container, PageHeader } from "@/components/layout/Container";

export const metadata: Metadata = { title: "Tạo chiến dịch – Quản trị" };

export default function NewCampaignPage() {
  return (
    <Container>
      <PageHeader title="Tạo chiến dịch" description="Chỉ tạo từ hồ sơ đã được duyệt." />
      <NewCampaign />
    </Container>
  );
}
