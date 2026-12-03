import type { Metadata } from "next";

import { RequireAuth } from "@/components/auth/RequireAuth";
import { Container } from "@/components/layout/Container";
import { DonationResult } from "@/components/donations/DonationResult";
import { parseIdOrNotFound } from "@/lib/route";

export const metadata: Metadata = { title: "Kết quả thanh toán" };

/** S-D02 – sandbox chuyển về đây sau khi thanh toán (FRONTEND_URL/donations/<id>/result) */
export default async function ResultPage({ params }: { params: Promise<{ id: string }> }) {
  const id = parseIdOrNotFound((await params).id);
  return (
    <RequireAuth>
      <Container>
        <DonationResult id={id} />
      </Container>
    </RequireAuth>
  );
}
