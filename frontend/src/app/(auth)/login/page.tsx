import type { Metadata } from "next";
import { Suspense } from "react";

import { AuthShell } from "@/components/auth/AuthShell";
import { LoginForm } from "@/components/auth/LoginForm";
import { LoadingBlock } from "@/components/ui";

export const metadata: Metadata = { title: "Đăng nhập" };

export default function LoginPage() {
  return (
    <AuthShell
      heading="Kết nối yêu thương"
      intro="Nền tảng kết nối người cần hỗ trợ với các nhà hảo tâm."
      title="Đăng nhập"
    >
      {/* LoginForm đọc ?next= bằng useSearchParams → cần Suspense */}
      <Suspense fallback={<LoadingBlock />}>
        <LoginForm />
      </Suspense>
    </AuthShell>
  );
}
