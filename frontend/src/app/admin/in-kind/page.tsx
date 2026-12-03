import type { Metadata } from "next";

import { AdminInKind } from "@/components/admin/AdminInKind";
import { Container, PageHeader } from "@/components/layout/Container";

export const metadata: Metadata = { title: "Hiện vật – Quản trị" };

export default function AdminInKindPage() {
  return (
    <Container>
      <PageHeader title="Quản lý hiện vật" description="Xác nhận tiếp nhận, bàn giao (kèm minh chứng), huỷ cam kết quá hạn." />
      <AdminInKind />
    </Container>
  );
}
