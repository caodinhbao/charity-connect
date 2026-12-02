"use client";

import { useEffect } from "react";

import { Container } from "@/components/layout/Container";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/Card";

/** Lỗi không lường trước trong một trang: hiện thông báo thân thiện, không lộ chi tiết. */
export default function GlobalError({ error, reset }: { error: Error; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <Container>
      <EmptyState
        icon="⚠️"
        title="Đã có lỗi xảy ra"
        description="Trang gặp sự cố khi hiển thị. Vui lòng thử lại."
        action={<Button onClick={reset}>Thử lại</Button>}
      />
    </Container>
  );
}
