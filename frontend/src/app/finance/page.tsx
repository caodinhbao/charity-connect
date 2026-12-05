import type { Metadata } from "next";
import { Suspense } from "react";

import { FinanceReport } from "@/components/finance/FinanceReport";
import { Container, PageHeader } from "@/components/layout/Container";
import { LoadingBlock } from "@/components/ui";

export const metadata: Metadata = {
  title: "Tài chính công khai",
  description: "Minh bạch các khoản quyên góp và chi tiêu của chiến dịch.",
};

export default function FinancePage() {
  return (
    <Container>
      <PageHeader
        title="Báo cáo tài chính công khai"
        description="Minh bạch các khoản quyên góp và chi tiêu của chiến dịch."
      />
      {/* FinanceReport đọc bộ lọc từ URL bằng useSearchParams → cần Suspense */}
      <Suspense fallback={<LoadingBlock label="Đang tải báo cáo…" />}>
        <FinanceReport />
      </Suspense>
    </Container>
  );
}
