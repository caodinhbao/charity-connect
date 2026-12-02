import type { ReactNode } from "react";

import { RequireAuth } from "@/components/auth/RequireAuth";

/**
 * Mọi trang dưới /admin chỉ dành cho Admin (C04 duyệt hồ sơ, C07 chiến dịch, D06 khoản chi…).
 * Chỉ là lớp giao diện – backend vẫn chặn API Admin bằng `require_admin`.
 */
export default function AdminLayout({ children }: { children: ReactNode }) {
  return <RequireAuth role="admin">{children}</RequireAuth>;
}
