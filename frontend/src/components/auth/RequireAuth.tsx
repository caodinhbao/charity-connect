"use client";

/**
 * Route guard phía giao diện. Bọc trang/layout cần đăng nhập:
 *
 *   <RequireAuth>…</RequireAuth>               // người đã đăng nhập
 *   <RequireAuth role="admin">…</RequireAuth>  // chỉ Admin
 *
 * Chưa đăng nhập → chuyển sang /login?next=<trang này>, đăng nhập xong quay lại.
 * Sai vai trò → báo "không có quyền" (không chuyển trang).
 * Vừa bấm Đăng xuất ở trang cần đăng nhập → về trang chủ.
 *
 * Đây chỉ là trải nghiệm người dùng: quyền thật do backend kiểm tra ở mọi API (NFR-SEC-02).
 */

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, type ReactNode } from "react";

import { Container } from "@/components/layout/Container";
import { ButtonLink, EmptyState, ErrorAlert, LoadingBlock } from "@/components/ui";
import { useAuth } from "@/lib/auth/AuthProvider";
import { loginUrl } from "@/lib/auth/redirect";
import type { UserRole } from "@/lib/api/types";

interface Props {
  role?: UserRole;
  children: ReactNode;
}

export function RequireAuth(props: Props) {
  // useSearchParams cần Suspense khi build tĩnh
  return (
    <Suspense fallback={<LoadingBlock label="Đang tải…" />}>
      <Guard {...props} />
    </Suspense>
  );
}

function Guard({ role, children }: Props) {
  const { status, user, endReason, endedAt, error, reload } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams().toString();

  useEffect(() => {
    if (status !== "anonymous") return;
    // Lý do thoát phiên chỉ tính khi xảy ra ngay tại trang này
    const reason = endedAt === pathname ? endReason : null;
    if (reason === "logout") {
      router.replace("/");
      return;
    }
    const here = search ? `${pathname}?${search}` : pathname;
    router.replace(loginUrl(here, reason === "expired" ? "expired" : undefined));
  }, [status, endReason, endedAt, pathname, search, router]);

  if (status === "error") {
    return (
      <Container className="py-10">
        <ErrorAlert error={error} title="Không tải được thông tin tài khoản" onRetry={reload} />
      </Container>
    );
  }
  // Đang tải, hoặc đang chuyển sang /login / trang chủ
  if (status !== "authenticated" || !user) {
    return <LoadingBlock label="Đang kiểm tra đăng nhập…" />;
  }
  if (role && user.role !== role) {
    return (
      <Container className="py-10">
        <EmptyState
          icon="🔒"
          title="Bạn không có quyền xem trang này"
          description="Trang này chỉ dành cho quản trị viên."
          action={<ButtonLink href="/" variant="outline">Về trang chủ</ButtonLink>}
        />
      </Container>
    );
  }
  return <>{children}</>;
}
