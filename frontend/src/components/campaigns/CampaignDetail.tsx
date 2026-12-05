"use client";

/**
 * S-C03 – Chi tiết chiến dịch: ảnh, mô tả, mục tiêu – đã nhận (chỉ tiền đã xác nhận),
 * thanh tiến độ (> 100% vẫn hiện số thật), hạn chót, hiện vật cần, người ủng hộ, nút quyên góp.
 */

import Link from "next/link";

import { Container } from "@/components/layout/Container";
import {
  Alert,
  Badge,
  ButtonLink,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  ErrorAlert,
  LoadingBlock,
  ProgressBar,
  StatusBadge,
} from "@/components/ui";
import { isApiError } from "@/lib/api/client";
import { campaignsApi, deadlineLabel, type Campaign } from "@/lib/api/campaigns";
import { formatDate, formatVND } from "@/lib/format";
import { useFetch } from "@/lib/useFetch";
import { CampaignCover } from "./CampaignCover";
import { DonateActions } from "./DonateActions";
import { DonorList } from "./DonorList";
import { NeededItems } from "./NeededItems";

export function CampaignDetail({ id }: { id: number }) {
  const { data: c, error, reload } = useFetch(`campaign:${id}`, (signal) => campaignsApi.get(id, signal));

  if (error) {
    if (isApiError(error) && error.status === 404) return <NotFoundCampaign />;
    return (
      <Container>
        <ErrorAlert error={error} title="Không tải được chiến dịch" onRetry={reload} />
      </Container>
    );
  }
  if (!c) return <LoadingBlock label="Đang tải chiến dịch…" />;

  return (
    <Container className="space-y-6">
      <nav aria-label="Đường dẫn" className="text-sm text-muted">
        <Link href="/campaigns" className="hover:text-brand-700 hover:underline">← Tất cả chiến dịch</Link>
      </nav>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Cột trái: ảnh + nội dung */}
        <div className="space-y-6 lg:col-span-2">
          <header className="space-y-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <StatusBadge status={c.status} />
              {c.is_featured && <Badge tone="warning">Nổi bật</Badge>}
              {c.category && <Badge>{c.category}</Badge>}
              {c.region && <Badge tone="info">📍 {c.region}</Badge>}
            </div>
            <h1 className="text-2xl font-bold text-ink sm:text-3xl">{c.title}</h1>
          </header>

          <CampaignCover url={c.cover_url} title={c.title} className="rounded-xl border border-line" />

          {/* Thẻ tiến độ lặp lại ở đây cho mobile – desktop nằm ở cột phải */}
          <div className="lg:hidden"><ProgressCard campaign={c} /></div>

          <Card>
            <CardHeader title="Câu chuyện" />
            <CardBody>
              <p className="whitespace-pre-line break-words leading-relaxed text-ink">{c.description}</p>
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Hiện vật cần"
              description="Đã cam kết: nhà hảo tâm đã đăng ký gửi. Đã nhận: ban tổ chức đã thực nhận."
            />
            <CardBody><NeededItems items={c.needed_items} /></CardBody>
          </Card>

          <Card>
            <CardHeader title="Người ủng hộ" description="Chỉ hiện các khoản đã được xác nhận." />
            <CardBody><DonorList campaignId={c.id} /></CardBody>
          </Card>
        </div>

        {/* Cột phải (desktop): tiến độ + nút quyên góp, dính khi cuộn */}
        <aside className="hidden lg:block">
          <div className="sticky top-20"><ProgressCard campaign={c} /></div>
        </aside>
      </div>
    </Container>
  );
}

function ProgressCard({ campaign: c }: { campaign: Campaign }) {
  return (
    <Card>
      <CardBody className="space-y-4">
        <div>
          <p className="text-2xl font-bold text-brand-700">{formatVND(c.raised_amount)}</p>
          <p className="text-sm text-muted">đã nhận / mục tiêu {formatVND(c.goal_amount)}</p>
        </div>
        <ProgressBar percent={c.progress_percent} />
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <div>
            <dt className="text-muted">Thời hạn</dt>
            <dd className="font-medium text-ink">{deadlineLabel(c)}</dd>
          </div>
          <div>
            <dt className="text-muted">Kết thúc</dt>
            <dd className="font-medium text-ink">{formatDate(c.end_date)}</dd>
          </div>
        </dl>

        {c.status === "closed" ? (
          <Alert tone="info" title="Chiến dịch đã kết thúc">
            {c.closed_reason ? `Lý do: ${c.closed_reason}. ` : ""}
            Không nhận quyên góp mới. Cảm ơn mọi người đã chung tay!
          </Alert>
        ) : !c.is_accepting_donations ? (
          <Alert tone="info">Chiến dịch bắt đầu nhận quyên góp từ {formatDate(c.start_date)}.</Alert>
        ) : (
          <DonateActions campaign={c} />
        )}
        <p className="text-xs text-muted">
          Số đã nhận chỉ tính các khoản đã được xác nhận thanh toán.{" "}
          <Link href={`/finance?campaign=${c.id}`} className="font-medium text-brand-700 hover:underline">
            Xem thu chi công khai →
          </Link>
        </p>
      </CardBody>
    </Card>
  );
}

function NotFoundCampaign() {
  return (
    <Container>
      <EmptyState
        icon="🔍"
        title="Không tìm thấy chiến dịch"
        description="Chiến dịch không tồn tại hoặc chưa được công khai."
        action={<ButtonLink href="/campaigns" variant="outline">Xem các chiến dịch khác</ButtonLink>}
      />
    </Container>
  );
}
