import type { Metadata } from "next";

import { AdminDonations } from "@/components/admin/AdminDonations";
import { Container, PageHeader } from "@/components/layout/Container";

export const metadata: Metadata = { title: "Giao dịch – Quản trị" };

export default function AdminDonationsPage() {
  return (
    <Container>
      <PageHeader title="Giao dịch quyên góp" description="Lọc theo chiến dịch, trạng thái; bấm một dòng để xem chi tiết." />
      <AdminDonations />
    </Container>
  );
}
