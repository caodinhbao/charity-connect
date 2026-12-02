"use client";

import { Card, CardBody, CardHeader } from "@/components/ui";
import { useAuth } from "@/lib/auth/AuthProvider";
import { formatDate } from "@/lib/format";

const ROLE_LABEL = { user: "Người dùng", admin: "Quản trị viên" } as const;

/** Thông tin người đang đăng nhập (GET /api/v1/auth/me) */
export function AccountInfo() {
  const { user } = useAuth();
  if (!user) return null;

  const rows: [string, string][] = [
    ["Họ và tên", user.full_name],
    ["Email", user.email],
    ["Số điện thoại", user.phone ?? "Chưa cập nhật"],
    ["Vai trò", ROLE_LABEL[user.role]],
    ["Ngày tham gia", formatDate(user.created_at)],
  ];

  return (
    <Card className="max-w-2xl">
      <CardHeader title="Thông tin cá nhân" />
      <CardBody>
        <dl className="divide-y divide-line">
          {rows.map(([label, value]) => (
            <div key={label} className="grid gap-1 py-3 sm:grid-cols-3 sm:gap-4">
              <dt className="text-sm text-muted">{label}</dt>
              <dd className="break-words text-sm font-medium text-ink sm:col-span-2">{value}</dd>
            </div>
          ))}
        </dl>
      </CardBody>
    </Card>
  );
}
