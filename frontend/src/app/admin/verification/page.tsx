import type { Metadata } from "next";
import { Suspense } from "react";

import { AdminVerification } from "@/components/admin/AdminVerification";
import { Container, PageHeader } from "@/components/layout/Container";
import { LoadingBlock } from "@/components/ui";

export const metadata: Metadata = { title: "Xác minh hồ sơ – Quản trị" };

export default function AdminVerificationPage() {
  return (
    <Container>
      <PageHeader
        title="Quản lý xác minh hồ sơ"
        description="Kiểm tra thông tin, minh chứng và xử lý hồ sơ cần hỗ trợ."
      />
      {/* AdminVerification đọc bộ lọc từ URL bằng useSearchParams → cần Suspense */}
      <Suspense fallback={<LoadingBlock />}>
        <AdminVerification />
      </Suspense>
    </Container>
  );
}
