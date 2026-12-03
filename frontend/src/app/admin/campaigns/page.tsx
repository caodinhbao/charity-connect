import type { Metadata } from "next";

import { AdminCampaignList } from "@/components/admin/campaigns/AdminCampaignList";
import { Container, PageHeader } from "@/components/layout/Container";

export const metadata: Metadata = { title: "Chiến dịch – Quản trị" };

export default function AdminCampaignsPage() {
  return (
    <Container>
      <PageHeader title="Chiến dịch" description="Mọi trạng thái, kể cả bản nháp." />
      <AdminCampaignList />
    </Container>
  );
}
