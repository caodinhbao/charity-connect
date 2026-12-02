"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { ButtonLink } from "@/components/ui/Button";
import { cn } from "@/lib/cn";
import { Container } from "./Container";
import { isActive, MAIN_NAV } from "./nav";

/**
 * Header responsive: desktop hiện menu ngang; mobile (< 768px) có nút ☰ mở menu dọc.
 * Khu vực tài khoản (`AccountActions` cuối file) – B05 thay nút Đăng nhập/Đăng ký bằng menu
 * người dùng (tên, Hồ sơ của tôi, Admin, Đăng xuất) khi đã đăng nhập.
 */
export function Header() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  // Đóng menu mobile khi chuyển trang
  useEffect(() => setOpen(false), [pathname]);

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-surface/95 backdrop-blur">
      <Container className="flex h-16 items-center justify-between gap-4">
        <Link href="/" className="flex items-center gap-2 font-bold text-brand-700">
          <span aria-hidden className="grid h-8 w-8 place-items-center rounded-lg bg-brand-600 text-white">
            ♥
          </span>
          <span className="text-lg">CharityConnect</span>
        </Link>

        <nav aria-label="Menu chính" className="hidden md:block">
          <ul className="flex items-center gap-1">
            {MAIN_NAV.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={isActive(pathname, item.href) ? "page" : undefined}
                  className={cn(
                    "rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                    isActive(pathname, item.href)
                      ? "bg-brand-50 text-brand-700"
                      : "text-muted hover:bg-canvas hover:text-ink",
                  )}
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <div className="hidden items-center gap-2 md:flex">
          <AccountActions />
        </div>

        <button
          type="button"
          className="grid h-10 w-10 place-items-center rounded-lg text-xl hover:bg-canvas md:hidden"
          aria-label={open ? "Đóng menu" : "Mở menu"}
          aria-expanded={open}
          aria-controls="mobile-menu"
          onClick={() => setOpen((v) => !v)}
        >
          {open ? "✕" : "☰"}
        </button>
      </Container>

      {open && (
        <div id="mobile-menu" className="border-t border-line bg-surface md:hidden">
          <Container className="space-y-1 py-3">
            <nav aria-label="Menu chính (mobile)">
              {MAIN_NAV.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={isActive(pathname, item.href) ? "page" : undefined}
                  className={cn(
                    "block rounded-lg px-3 py-2.5 text-base font-medium",
                    isActive(pathname, item.href) ? "bg-brand-50 text-brand-700" : "text-ink",
                  )}
                >
                  {item.label}
                </Link>
              ))}
            </nav>
            <div className="grid grid-cols-2 gap-2 border-t border-line pt-3">
              <AccountActions block />
            </div>
          </Container>
        </div>
      )}
    </header>
  );
}

function AccountActions({ block = false }: { block?: boolean }) {
  return (
    <>
      <ButtonLink href="/login" variant="outline" block={block}>Đăng nhập</ButtonLink>
      <ButtonLink href="/register" block={block}>Đăng ký</ButtonLink>
    </>
  );
}
