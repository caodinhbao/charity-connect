"use client";

import { useState, type FormEvent, type ReactNode } from "react";

import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Checkbox,
  EmptyState,
  ErrorAlert,
  FormField,
  Input,
  LoadingBlock,
  Pagination,
  ProgressBar,
  Select,
  STATUS,
  StatusBadge,
  Textarea,
  useToast,
} from "@/components/ui";
import { api, ApiError, isApiError } from "@/lib/api/client";
import { formatDate, formatDateTime, formatVND, formatVNDShort } from "@/lib/format";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader title={title} />
      <CardBody className="space-y-4">{children}</CardBody>
    </Card>
  );
}

export function UiShowcase() {
  const toast = useToast();
  const [page, setPage] = useState(3);
  const [health, setHealth] = useState<string | null>(null);
  const [healthError, setHealthError] = useState<unknown>(null);
  const [checking, setChecking] = useState(false);

  async function checkApi() {
    setChecking(true);
    setHealth(null);
    setHealthError(null);
    try {
      const res = await api.get<{ status: string; database: string }>("/health", { auth: false });
      setHealth(`API: ${res.status} · Database: ${res.database}`);
    } catch (e) {
      setHealthError(e);
    } finally {
      setChecking(false);
    }
  }

  // Demo lỗi theo trường: gọi API đăng ký với dữ liệu sai → backend trả 422
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setSubmitting(true);
    setFieldErrors({});
    try {
      await api.post("/api/v1/auth/register", Object.fromEntries(form), { auth: false });
      toast.success("Đăng ký thành công (dữ liệu demo)");
    } catch (err) {
      if (isApiError(err) && err.code === "validation_error") setFieldErrors(err.fieldErrors);
      toast.error(err);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Section title="Button">
        <div className="flex flex-wrap gap-2">
          <Button>Primary</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="outline">Outline</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="danger">Danger</Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm">Nhỏ</Button>
          <Button size="lg">Lớn</Button>
          <Button loading>Đang gửi</Button>
          <Button disabled>Khoá</Button>
        </div>
        <Button block>Rộng hết khung (block)</Button>
      </Section>

      <Section title="Badge trạng thái">
        <div className="flex flex-wrap gap-2">
          {Object.keys(STATUS).map((s) => <StatusBadge key={s} status={s} />)}
        </div>
        <div className="flex gap-2"><Badge tone="brand">Nổi bật</Badge><Badge>Y tế</Badge></div>
      </Section>

      <Section title="Form + lỗi theo trường từ API">
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <FormField label="Email" required error={fieldErrors.email}>
            <Input name="email" type="email" defaultValue="sai-email" />
          </FormField>
          <FormField label="Mật khẩu" required error={fieldErrors.password} hint="≥ 8 ký tự, có chữ và số">
            <Input name="password" type="password" defaultValue="123" />
          </FormField>
          <FormField label="Họ tên" required error={fieldErrors.full_name}>
            <Input name="full_name" defaultValue="Nguyễn Văn A" />
          </FormField>
          <FormField label="Danh mục">
            <Select defaultValue="y-te">
              <option value="y-te">Y tế</option>
              <option value="giao-duc">Giáo dục</option>
            </Select>
          </FormField>
          <FormField label="Lời nhắn">
            <Textarea placeholder="Tối đa 200 ký tự" rows={3} />
          </FormField>
          <Checkbox label="Quyên góp ẩn danh" />
          <Button type="submit" loading={submitting} block>Gửi thử (backend trả 422)</Button>
        </form>
      </Section>

      <Section title="Alert & Toast">
        <Alert tone="info" title="Thông tin">Hồ sơ đang chờ Admin xác minh.</Alert>
        <Alert tone="success">Đã gửi hồ sơ thành công.</Alert>
        <Alert tone="warning" title="Cần bổ sung">Ảnh CCCD bị mờ, vui lòng chụp lại.</Alert>
        <ErrorAlert error={new ApiError(0, "network_error")} onRetry={() => toast.info("Thử lại…")} />
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => toast.success("Đã lưu")}>Toast thành công</Button>
          <Button variant="outline" onClick={() => toast.error(new ApiError(409, "conflict", "Hồ sơ đã gửi"))}>
            Toast lỗi
          </Button>
        </div>
      </Section>

      <Section title="Tiến độ & định dạng">
        <ProgressBar percent={42.5} />
        <ProgressBar percent={150} />
        <ul className="space-y-1 text-sm">
          <li>{formatVND(1_500_000)} · {formatVNDShort(1_500_000)} · {formatVNDShort(2_300_000_000)}</li>
          <li>{formatDate("2027-01-10")} · {formatDateTime(new Date())}</li>
        </ul>
      </Section>

      <Section title="Phân trang · Rỗng · Đang tải">
        <Pagination page={page} totalPages={12} onChange={setPage} />
        <EmptyState title="Chưa có chiến dịch nào" description="Hãy quay lại sau nhé." />
        <LoadingBlock />
      </Section>

      <Section title="Kết nối backend (API client)">
        <Button onClick={checkApi} loading={checking}>Gọi GET /health</Button>
        {health && <Alert tone="success">{health}</Alert>}
        <ErrorAlert error={healthError} title="Không gọi được API" onRetry={checkApi} />
      </Section>
    </div>
  );
}
