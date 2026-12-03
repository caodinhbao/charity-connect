"use client";

import type { ReactNode } from "react";

import { Container, PageHeader } from "@/components/layout/Container";
import { ButtonLink, EmptyState, ErrorAlert, LoadingBlock } from "@/components/ui";
import { isApiError } from "@/lib/api/client";
import { campaignsApi, type Campaign } from "@/lib/api/campaigns";
import { useFetch } from "@/lib/useFetch";

/**
 * Tải chiến dịch cho trang quyên góp; chỉ hiện form khi chiến dịch đang nhận quyên góp
 * (BR-D04 – backend vẫn kiểm tra lại khi gửi).
 */
export function CampaignGate({
  id,
  title,
  children,
}: {
  id: number;
  title: string;
  children: (campaign: Campaign) => ReactNode;
}) {
  const { data: c, error, reload } = useFetch(`campaign:${id}`, (s) => campaignsApi.get(id, s));
  const back = <ButtonLink href={`/campaigns/${id}`} variant="outline">Về trang chiến dịch</ButtonLink>;

  let body: ReactNode;
  if (error) {
    body =
      isApiError(error) && error.status === 404 ? (
        <EmptyState icon="🔍" title="Không tìm thấy chiến dịch"
                    action={<ButtonLink href="/campaigns" variant="outline">Xem chiến dịch khác</ButtonLink>} />
      ) : (
        <ErrorAlert error={error} title="Không tải được chiến dịch" onRetry={reload} />
      );
  } else if (!c) {
    body = <LoadingBlock />;
  } else if (!c.is_accepting_donations) {
    body = (
      <EmptyState
        icon="⏸"
        title="Chiến dịch hiện không nhận quyên góp"
        description={c.status === "closed" ? "Chiến dịch đã kết thúc." : "Chiến dịch chưa bắt đầu."}
        action={back}
      />
    );
  } else {
    body = children(c);
  }

  return (
    <Container className="space-y-6">
      <PageHeader title={title} description={c?.title} />
      {body}
    </Container>
  );
}
