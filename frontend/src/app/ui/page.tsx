import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Container, PageHeader } from "@/components/layout/Container";
import { UiShowcase } from "./UiShowcase";

export const metadata: Metadata = { title: "UI kit" };

// Render theo request (không dựng sẵn lúc build) để production trả đúng mã 404
export const dynamic = "force-dynamic";

/** Trang tra cứu bộ UI dùng chung – chỉ có khi chạy dev, production trả 404. */
export default function UiPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <Container>
      <PageHeader title="UI kit" description="Thành phần dùng chung – import từ @/components/ui" />
      <UiShowcase />
    </Container>
  );
}
