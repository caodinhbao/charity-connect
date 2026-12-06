"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { Button, ButtonLink, useToast } from "@/components/ui";
import type { User } from "@/lib/api/types";
import { useAuth } from "@/lib/auth/AuthProvider";
import { loginUrl } from "@/lib/auth/redirect";
import { cn } from "@/lib/cn";

/** Link trong menu người dùng. Thêm trang cá nhân mới vào đây. */
export function accountLinks(user: User): { href: string; label: string }[] {
  const links = [
    { href: "/account", label: "Tài khoản của tôi" },
    { href: "/account/donations", label: "Lịch sử quyên góp" },
    { href: "/profiles", label: "Hồ sơ của tôi" },
  ];
  if (user.role === "admin") links.push({ href: "/admin", label: "Quản trị" });
  return links;
}

function useLogout() {
  const { logout } = useAuth();
  const toast = useToast();
  return () => {
    logout();
    toast.info("Bạn đã đăng xuất");
  };
}

/** Link đăng nhập kèm `?next=<trang hiện tại>` (trừ khi đang ở trang đăng nhập/đăng ký) */
function useLoginHref(): string {
  const pathname = usePathname();
  return loginUrl(pathname);
}

function GuestButtons({ block = false }: { block?: boolean }) {
  const loginHref = useLoginHref();
  return (
    <>
      <ButtonLink href={loginHref} variant="outline" block={block}>Đăng nhập</ButtonLink>
      <ButtonLink href="/register" block={block}>Đăng ký</ButtonLink>
    </>
  );
}

function Avatar({ name }: { name: string }) {
  const initial = name.trim().split(/\s+/).at(-1)?.[0]?.toUpperCase() ?? "?";
  return (
    <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand-100 text-sm font-semibold text-brand-800">
      {initial}
    </span>
  );
}

/** Desktop: nút Đăng nhập/Đăng ký hoặc menu thả xuống của người dùng */
export function AccountMenu() {
  const { status, user } = useAuth();
  const pathname = usePathname();
  const onLogout = useLogout();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => setOpen(false), [pathname]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (status === "loading") {
    return <span aria-hidden className="h-8 w-32 animate-pulse rounded-lg bg-canvas" />;
  }
  if (status !== "authenticated" || !user) return <GuestButtons />;

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls="user-menu"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm font-medium text-ink hover:bg-canvas"
      >
        <Avatar name={user.full_name} />
        <span className="max-w-40 truncate">{user.full_name}</span>
        <span aria-hidden className="text-xs text-muted">▾</span>
      </button>

      {open && (
        <div
          id="user-menu"
          className="absolute right-0 mt-2 w-60 overflow-hidden rounded-lg border border-line bg-surface shadow-lg"
        >
          <div className="border-b border-line px-4 py-3">
            <p className="truncate text-sm font-medium text-ink">{user.full_name}</p>
            <p className="truncate text-xs text-muted">{user.email}</p>
          </div>
          <ul className="py-1">
            {accountLinks(user).map((l) => (
              <li key={l.href}>
                <Link
                  href={l.href}
                  aria-current={pathname === l.href ? "page" : undefined}
                  className={cn(
                    "block px-4 py-2 text-sm hover:bg-canvas",
                    pathname === l.href ? "font-medium text-brand-700" : "text-ink",
                  )}
                >
                  {l.label}
                </Link>
              </li>
            ))}
            <li className="border-t border-line">
              <button
                type="button"
                onClick={onLogout}
                className="block w-full px-4 py-2 text-left text-sm text-red-700 hover:bg-red-50"
              >
                Đăng xuất
              </button>
            </li>
          </ul>
        </div>
      )}
    </div>
  );
}

/** Mobile (trong menu ☰): danh sách link tài khoản + nút Đăng xuất */
export function MobileAccount() {
  const { status, user } = useAuth();
  const pathname = usePathname();
  const onLogout = useLogout();

  if (status === "loading") return null;
  if (status !== "authenticated" || !user) {
    return (
      <div className="grid grid-cols-2 gap-2">
        <GuestButtons block />
      </div>
    );
  }
  return (
    <div className="space-y-1">
      <div className="flex items-center gap-3 px-3 py-2">
        <Avatar name={user.full_name} />
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-ink">{user.full_name}</p>
          <p className="truncate text-xs text-muted">{user.email}</p>
        </div>
      </div>
      {accountLinks(user).map((l) => (
        <Link
          key={l.href}
          href={l.href}
          aria-current={pathname === l.href ? "page" : undefined}
          className={cn(
            "block rounded-lg px-3 py-2.5 text-base font-medium",
            pathname === l.href ? "bg-brand-50 text-brand-700" : "text-ink",
          )}
        >
          {l.label}
        </Link>
      ))}
      <Button variant="outline" block onClick={onLogout} className="mt-2 text-red-700">
        Đăng xuất
      </Button>
    </div>
  );
}
