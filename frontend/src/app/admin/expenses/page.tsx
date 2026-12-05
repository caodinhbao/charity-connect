import type { Metadata } from "next";

import { AdminExpenses } from "@/components/admin/AdminExpenses";
import { Container, PageHeader } from "@/components/layout/Container";

export const metadata: Metadata = { title: "Khoản chi – Quản trị" };

export default function AdminExpensesPage() {
  return (
    <Container>
      <PageHeader
        title="Quản lý khoản chi"
        description="Ghi nhận khoản chi kèm chứng từ, huỷ khoản ghi sai, bật/tắt công khai chứng từ."
      />
      <AdminExpenses />
    </Container>
  );
}
