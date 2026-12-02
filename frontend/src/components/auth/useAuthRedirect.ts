"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";

import { useAuth } from "@/lib/auth/AuthProvider";
import { safeNext } from "@/lib/auth/redirect";

/**
 * Dùng ở trang đăng nhập/đăng ký: trả về đích sau khi đăng nhập (`?next=`, đã lọc an toàn)
 * và tự chuyển đi nếu người dùng đã đăng nhập sẵn.
 */
export function useAuthRedirect(): string {
  const { status } = useAuth();
  const router = useRouter();
  const next = safeNext(useSearchParams().get("next"));

  useEffect(() => {
    if (status === "authenticated") router.replace(next);
  }, [status, next, router]);

  return next;
}
