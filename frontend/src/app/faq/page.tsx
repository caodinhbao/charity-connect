import type { Metadata } from "next";

import { FaqList } from "@/components/faq/FaqList";
import { Container, PageHeader } from "@/components/layout/Container";

export const metadata: Metadata = { title: "Câu hỏi thường gặp" };

export default function FaqPage() {
  return (
    <Container className="max-w-3xl">
      <PageHeader title="Câu hỏi thường gặp" description="Cách quyên góp, quy trình hỗ trợ và minh bạch." />
      <FaqList />
    </Container>
  );
}
