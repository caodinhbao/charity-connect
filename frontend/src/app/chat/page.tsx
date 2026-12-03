import type { Metadata } from "next";

import { ChatPanel } from "@/components/chat/ChatPanel";
import { Container, PageHeader } from "@/components/layout/Container";

export const metadata: Metadata = {
  title: "Trợ lý hỏi đáp",
  description: "Hỏi đáp về cách quyên góp, quy trình hỗ trợ và các chiến dịch công khai.",
};

export default function ChatPage() {
  return (
    <Container className="max-w-3xl">
      <PageHeader
        title="Trợ lý hỏi đáp"
        description="Trả lời dựa trên câu hỏi thường gặp và thông tin công khai của các chiến dịch, kèm nguồn tham khảo."
      />
      <div className="flex h-[min(70dvh,42rem)] flex-col overflow-hidden rounded-2xl border border-line bg-surface">
        <ChatPanel className="flex-1" />
      </div>
    </Container>
  );
}
