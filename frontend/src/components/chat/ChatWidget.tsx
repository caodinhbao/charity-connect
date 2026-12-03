"use client";

/** Nút chat nổi góc màn hình (S-R01). Ẩn ở trang /chat (đã có khung lớn). */

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { ChatPanel } from "./ChatPanel";

export function ChatWidget() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  // Trang chat đầy đủ, trang Admin: không cần nút nổi
  if (pathname === "/chat" || pathname.startsWith("/admin")) return null;

  return (
    <div className="fixed bottom-4 right-4 z-40 flex flex-col items-end gap-3">
      {open && (
        <section
          role="dialog"
          aria-label="Trợ lý hỏi đáp"
          className="flex h-[min(32rem,calc(100dvh-6rem))] w-[min(24rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-xl"
        >
          <header className="flex items-center justify-between border-b border-line bg-brand-600 px-4 py-3 text-white">
            <p className="font-semibold">Trợ lý CharityConnect</p>
            <div className="flex items-center gap-3 text-sm">
              <Link href="/chat" className="underline-offset-2 hover:underline">Mở rộng</Link>
              <button type="button" aria-label="Đóng trợ lý" onClick={() => setOpen(false)} className="text-lg leading-none">
                ✕
              </button>
            </div>
          </header>
          <ChatPanel className="flex-1" compact />
        </section>
      )}
      <button
        type="button"
        aria-label={open ? "Đóng trợ lý hỏi đáp" : "Mở trợ lý hỏi đáp"}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="grid h-14 w-14 place-items-center rounded-full bg-brand-600 text-2xl text-white shadow-lg hover:bg-brand-700"
      >
        {open ? "✕" : "💬"}
      </button>
    </div>
  );
}
