import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Gói gọn server + thư viện cần thiết vào .next/standalone → image Docker nhỏ
  output: "standalone",
  poweredByHeader: false,
  reactStrictMode: true,
};

export default nextConfig;
