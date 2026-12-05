import type { Metadata } from "next";

import { RequireAuth } from "@/components/auth/RequireAuth";
import { Container, PageHeader } from "@/components/layout/Container";
import { ProfileEditor } from "@/components/profiles/ProfileEditor";
import { parseIdOrNotFound } from "@/lib/route";

export const metadata: Metadata = { title: "Sửa hồ sơ" };

/** WF03 – sửa bản nháp / bổ sung khi Admin yêu cầu (need_more_info) */
export default async function EditProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const id = parseIdOrNotFound((await params).id);
  return (
    <RequireAuth>
      <Container>
        <PageHeader title="Hoàn thiện hồ sơ" description="Vui lòng cung cấp thông tin và minh chứng chính xác." />
        <ProfileEditor profileId={id} />
      </Container>
    </RequireAuth>
  );
}
