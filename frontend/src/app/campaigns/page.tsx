import type { Metadata } from "next";
import { Suspense } from "react";

import { CampaignBrowser } from "@/components/campaigns/CampaignBrowser";
import { Container, PageHeader } from "@/components/layout/Container";
import { LoadingBlock } from "@/components/ui";

export const metadata: Metadata = {
  title: "Chiến dịch",
  description: "Các chiến dịch gây quỹ từ hồ sơ đã được xác minh.",
};

export default function CampaignsPage() {
  return (
    <Container>
      <PageHeader
        title="Chiến dịch"
        description="Mỗi chiến dịch được lập từ một hồ sơ hoàn cảnh đã được xác minh."
      />
      {/* CampaignBrowser đọc bộ lọc từ URL bằng useSearchParams → cần Suspense */}
      <Suspense fallback={<LoadingBlock label="Đang tải chiến dịch…" />}>
        <CampaignBrowser />
      </Suspense>
    </Container>
  );
}
