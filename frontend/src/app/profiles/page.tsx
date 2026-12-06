import type { Metadata } from "next";

import { RequireAuth } from "@/components/auth/RequireAuth";
import { Container, PageHeader } from "@/components/layout/Container";
import { MyProfiles } from "@/components/profiles/MyProfiles";
import { ButtonLink } from "@/components/ui";

export const metadata: Metadata = { title: "Hồ sơ của tôi" };

export default function MyProfilesPage() {
  return (
    <RequireAuth>
      <Container>
        <PageHeader
          title="Hồ sơ của tôi"
          description="Hồ sơ hoàn cảnh bạn đã tạo và trạng thái xác minh."
          action={<ButtonLink href="/profiles/new">+ Tạo hồ sơ mới</ButtonLink>}
        />
        <MyProfiles />
      </Container>
    </RequireAuth>
  );
}
