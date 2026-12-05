import type { Metadata } from "next";

import { RequireAuth } from "@/components/auth/RequireAuth";
import { Container, PageHeader } from "@/components/layout/Container";
import { ProfileStatusView } from "@/components/profiles/ProfileStatusView";
import { parseIdOrNotFound } from "@/lib/route";

export const metadata: Metadata = { title: "Trạng thái hồ sơ" };

/** WF04 – theo dõi trạng thái hồ sơ */
export default async function ProfileStatusPage({ params }: { params: Promise<{ id: string }> }) {
  const id = parseIdOrNotFound((await params).id);
  return (
    <RequireAuth>
      <Container>
        <PageHeader title="Theo dõi trạng thái hồ sơ" description="Xem tiến trình và kết quả xét duyệt hồ sơ của bạn." />
        <ProfileStatusView id={id} />
      </Container>
    </RequireAuth>
  );
}
