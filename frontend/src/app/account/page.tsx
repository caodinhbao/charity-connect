import type { Metadata } from "next";

import { AccountInfo } from "@/components/account/AccountInfo";
import { RequireAuth } from "@/components/auth/RequireAuth";
import { Container, PageHeader } from "@/components/layout/Container";

export const metadata: Metadata = { title: "Tài khoản của tôi" };

export default function AccountPage() {
  return (
    <RequireAuth>
      <Container>
        <PageHeader title="Tài khoản của tôi" />
        <AccountInfo />
      </Container>
    </RequireAuth>
  );
}
