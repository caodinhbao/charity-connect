import type { ReactNode } from "react";

import { Container } from "@/components/layout/Container";
import { Card, CardBody } from "@/components/ui";

/** Khung trang đăng nhập / đăng ký (WF01, WF02): giới thiệu bên trái, form bên phải (mobile: xếp dọc) */
export function AuthShell({
  heading,
  intro,
  title,
  children,
}: {
  heading: string;
  intro: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <Container className="grid items-center gap-8 md:grid-cols-2 md:gap-12">
      <div className="space-y-3 text-center md:text-left">
        <p className="text-2xl font-bold text-brand-700 sm:text-3xl">{heading}</p>
        <p className="text-muted">{intro}</p>
      </div>
      <Card className="mx-auto w-full max-w-md">
        <CardBody className="space-y-5 p-5 sm:p-8">
          <h1 className="text-xl font-semibold text-ink">{title}</h1>
          {children}
        </CardBody>
      </Card>
    </Container>
  );
}
