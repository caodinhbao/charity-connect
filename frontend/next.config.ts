import type { NextConfig } from "next";

// Header bảo mật cho mọi trang (F03). Không đặt CSP script-src: Next.js dùng script nội tuyến,
// muốn chặt cần nonce – để sau MVP. Token nằm ở localStorage nên giữ nguyên tắc
// không chèn HTML thô (không dùng dangerouslySetInnerHTML) để tránh XSS.
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  // Gói gọn server + thư viện cần thiết vào .next/standalone → image Docker nhỏ
  output: "standalone",
  poweredByHeader: false,
  reactStrictMode: true,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
