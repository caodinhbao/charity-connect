import type { Metadata } from "next";

import { RequireAuth } from "@/components/auth/RequireAuth";
import { DonationHistory } from "@/components/donations/DonationHistory";
import { Container, PageHeader } from "@/components/layout/Container";

export const metadata: Metadata = { title: "Lịch sử quyên góp" };

/** S-D03 – RequireAuth đã có Suspense cho useSearchParams */
export default function MyDonationsPage() {
  return (
    <RequireAuth>
      <Container>
        <PageHeader title="Lịch sử quyên góp" description="Các khoản tiền và hiện vật bạn đã ủng hộ." />
        <DonationHistory />
      </Container>
    </RequireAuth>
  );
}
