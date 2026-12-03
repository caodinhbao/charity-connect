import type { Metadata } from "next";

import { EditCampaign } from "@/components/admin/campaigns/EditCampaign";
import { Container, PageHeader } from "@/components/layout/Container";
import { parseIdOrNotFound } from "@/lib/route";

export const metadata: Metadata = { title: "Quản lý chiến dịch – Quản trị" };

export default async function EditCampaignPage({ params }: { params: Promise<{ id: string }> }) {
  const id = parseIdOrNotFound((await params).id);
  return (
    <Container>
      <PageHeader title={`Chiến dịch #${id}`} />
      <EditCampaign id={id} />
    </Container>
  );
}
