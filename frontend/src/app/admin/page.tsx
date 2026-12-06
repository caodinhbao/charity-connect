import type { Metadata } from "next";

import Link from "next/link";

import { Container, PageHeader } from "@/components/layout/Container";
import { Card, CardBody } from "@/components/ui";

export const metadata: Metadata = { title: "Quản trị" };

// Các mục quản trị – thêm link khi trang tương ứng hoàn thành
const SECTIONS: { title: string; description: string; href?: string; task?: string }[] = [
  { title: "Duyệt hồ sơ", description: "Xem, phê duyệt, từ chối hoặc yêu cầu bổ sung hồ sơ.", href: "/admin/verification" },
  { title: "Chiến dịch", description: "Tạo chiến dịch từ hồ sơ đã duyệt, sửa, công khai, đóng.", href: "/admin/campaigns" },
  { title: "Giao dịch quyên góp", description: "Lọc theo chiến dịch, trạng thái; xem chi tiết giao dịch.", href: "/admin/donations" },
  { title: "Hiện vật", description: "Xác nhận tiếp nhận, bàn giao kèm minh chứng, huỷ cam kết quá hạn.", href: "/admin/in-kind" },
  { title: "Khoản chi", description: "Ghi nhận khoản chi và chứng từ cho từng chiến dịch.", href: "/admin/expenses" },
];

export default function AdminHomePage() {
  return (
    <Container>
      <PageHeader title="Quản trị" description="Khu vực dành cho quản trị viên." />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {SECTIONS.map((s) => (
          <Card key={s.title} className={s.href ? "relative hover:border-brand-300" : "opacity-70"}>
            <CardBody className="space-y-1">
              <p className="font-semibold text-ink">
                {s.href ? (
                  <Link href={s.href} className="after:absolute after:inset-0 hover:text-brand-700">{s.title}</Link>
                ) : (
                  s.title
                )}
              </p>
              <p className="text-sm text-muted">{s.description}</p>
              {s.task && <p className="text-xs text-muted">Sắp có ({s.task})</p>}
            </CardBody>
          </Card>
        ))}
      </div>
    </Container>
  );
}
