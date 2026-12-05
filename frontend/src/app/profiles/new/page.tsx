import type { Metadata } from "next";

import { RequireAuth } from "@/components/auth/RequireAuth";
import { Container, PageHeader } from "@/components/layout/Container";
import { ProfileEditor } from "@/components/profiles/ProfileEditor";

export const metadata: Metadata = { title: "Tạo hồ sơ cần hỗ trợ" };

/** WF03 – bắt buộc đăng nhập: RequireAuth chuyển sang /login?next=/profiles/new */
export default function NewProfilePage() {
  return (
    <RequireAuth>
      <Container>
        <PageHeader title="Tạo hồ sơ cần hỗ trợ" description="Vui lòng cung cấp thông tin và minh chứng chính xác." />
        <ProfileEditor />
      </Container>
    </RequireAuth>
  );
}
