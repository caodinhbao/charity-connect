import type { Metadata } from "next";

import { PledgeScreen } from "@/components/donations/screens";
import { parseIdOrNotFound } from "@/lib/route";

export const metadata: Metadata = { title: "Quyên góp hiện vật" };

/** S-D06 – ?item=<id> chọn sẵn món (từ nút "Góp" cạnh từng hiện vật) */
export default async function PledgePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ item?: string }>;
}) {
  const id = parseIdOrNotFound((await params).id);
  const item = Number((await searchParams).item);
  return <PledgeScreen campaignId={id} itemId={Number.isSafeInteger(item) && item > 0 ? item : undefined} />;
}
