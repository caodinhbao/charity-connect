import type { Metadata } from "next";

import { DonateScreen } from "@/components/donations/screens";
import { parseIdOrNotFound } from "@/lib/route";

export const metadata: Metadata = { title: "Quyên góp tiền" };

/** S-D01 – bắt buộc đăng nhập (QĐ1): RequireAuth chuyển sang /login?next=… */
export default async function DonatePage({ params }: { params: Promise<{ id: string }> }) {
  return <DonateScreen campaignId={parseIdOrNotFound((await params).id)} />;
}
