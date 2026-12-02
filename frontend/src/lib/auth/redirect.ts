/**
 * Đường dẫn quay lại sau đăng nhập (`/login?next=/profiles/3`).
 *
 * Chỉ nhận đường dẫn nội bộ: chặn open redirect kiểu `?next=https://lừa-đảo.vn`,
 * `//evil.com`, `/\evil.com`, `javascript:`…
 */

const AUTH_PAGES = ["/login", "/register"];

export function safeNext(next: string | null | undefined, fallback = "/"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) {
    return fallback;
  }
  // Ký tự điều khiển / khoảng trắng: trình duyệt có thể bỏ đi rồi hiểu thành "//"
  if (/[\u0000-\u001f\u007f\s\\]/.test(next)) return fallback;
  try {
    const url = new URL(next, "http://x.invalid");
    if (url.origin !== "http://x.invalid") return fallback;
    // Không quay lại trang đăng nhập/đăng ký (tránh vòng lặp)
    if (AUTH_PAGES.includes(url.pathname)) return fallback;
    return url.pathname + url.search + url.hash;
  } catch {
    return fallback;
  }
}

/** `/login?next=<trang hiện tại>` – dùng khi bắt buộc đăng nhập */
export function loginUrl(next?: string, reason?: "expired"): string {
  const params = new URLSearchParams();
  const target = next ? safeNext(next, "") : "";
  if (target && target !== "/") params.set("next", target);
  if (reason) params.set("reason", reason);
  const qs = params.toString();
  return qs ? `/login?${qs}` : "/login";
}
