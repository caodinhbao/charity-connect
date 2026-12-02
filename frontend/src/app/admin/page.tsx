import type { Metadata } from "next";

import { Container, PageHeader } from "@/components/layout/Container";
import { Card, CardBody } from "@/components/ui";

export const metadata: Metadata = { title: "Quản trị" };

// Các mục quản trị – thêm link khi trang tương ứng hoàn thành
const SECTIONS = [
  { title: "Duyệt hồ sơ", description: "Xem, phê duyệt, từ chối hoặc yêu cầu bổ sung hồ sơ.", task: "C04" },
  { title: "Chiến dịch", description: "Tạo chiến dịch từ hồ sơ đã duyệt, công khai, đóng.", task: "C07" },
  { title: "Khoản chi", description: "Ghi nhận khoản chi và chứng từ cho từng chiến dịch.", task: "D06" },
];

export default function AdminHomePage() {
  return (
    <Container>
      <PageHeader title="Quản trị" description="Khu vực dành cho quản trị viên." />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {SECTIONS.map((s) => (
          <Card key={s.title}>
            <CardBody className="space-y-1">
              <p className="font-semibold text-ink">{s.title}</p>
              <p className="text-sm text-muted">{s.description}</p>
              <p className="text-xs text-muted">Sắp có ({s.task})</p>
            </CardBody>
          </Card>
        ))}
      </div>
    </Container>
  );
}
