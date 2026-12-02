import type { Metadata } from "next";
import { Suspense } from "react";

import { AuthShell } from "@/components/auth/AuthShell";
import { RegisterForm } from "@/components/auth/RegisterForm";
import { LoadingBlock } from "@/components/ui";

export const metadata: Metadata = { title: "Đăng ký" };

export default function RegisterPage() {
  return (
    <AuthShell
      heading="Tham gia CharityConnect"
      intro="Tạo tài khoản để kết nối và lan tỏa những giá trị tốt đẹp đến cộng đồng."
      title="Đăng ký tài khoản"
    >
      <Suspense fallback={<LoadingBlock />}>
        <RegisterForm />
      </Suspense>
    </AuthShell>
  );
}
