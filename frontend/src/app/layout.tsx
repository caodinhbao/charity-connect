import type { Metadata, Viewport } from "next";

import { ChatWidget } from "@/components/chat/ChatWidget";
import { Footer } from "@/components/layout/Footer";
import { Header } from "@/components/layout/Header";
import { ToastProvider } from "@/components/ui/Toast";
import { AuthProvider } from "@/lib/auth/AuthProvider";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "CharityConnect – Kết nối yêu thương",
    template: "%s | CharityConnect",
  },
  description:
    "Nền tảng kết nối người cần hỗ trợ với nhà hảo tâm: hồ sơ được xác minh, quyên góp minh bạch.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0d9488",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="vi">
      <body className="flex min-h-dvh flex-col antialiased">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-4 focus:py-2 focus:shadow"
        >
          Bỏ qua menu
        </a>
        <ToastProvider>
          <AuthProvider>
            <Header />
            <main id="main" className="flex-1 py-6 sm:py-10">
              {children}
            </main>
            <Footer />
            <ChatWidget />
          </AuthProvider>
        </ToastProvider>
      </body>
    </html>
  );
}
