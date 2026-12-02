import Link from "next/link";

import { Container } from "./Container";
import { MAIN_NAV } from "./nav";

export function Footer() {
  return (
    <footer className="mt-16 border-t border-line bg-surface">
      <Container className="flex flex-col gap-4 py-8 text-sm text-muted sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="font-semibold text-ink">CharityConnect</p>
          <p>Kết nối yêu thương – minh bạch từng đồng.</p>
        </div>
        <nav aria-label="Liên kết cuối trang" className="flex flex-wrap gap-x-4 gap-y-2">
          {MAIN_NAV.map((item) => (
            <Link key={item.href} href={item.href} className="hover:text-ink">
              {item.label}
            </Link>
          ))}
        </nav>
        <p>© {new Date().getFullYear()} CharityConnect</p>
      </Container>
    </footer>
  );
}
