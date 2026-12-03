/** Menu chính. Thêm trang mới vào đây để hiện trên cả desktop và mobile. */
export interface NavItem {
  href: string;
  label: string;
}

export const MAIN_NAV: NavItem[] = [
  { href: "/", label: "Trang chủ" },
  { href: "/campaigns", label: "Chiến dịch" },
  { href: "/finance", label: "Tài chính công khai" },
  { href: "/faq", label: "Hỏi đáp" },
];

/** Link đang mở: "/" chỉ khớp đúng, link khác khớp cả trang con (/campaigns/12) */
export function isActive(pathname: string, href: string): boolean {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}
