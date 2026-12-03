"use client";

/** Trang quyên góp (client) – server page không truyền được hàm render sang client component */

import { RequireAuth } from "@/components/auth/RequireAuth";
import { CampaignGate } from "./CampaignGate";
import { DonateForm } from "./DonateForm";
import { PledgeForm } from "./PledgeForm";

export function DonateScreen({ campaignId }: { campaignId: number }) {
  return (
    <RequireAuth>
      <CampaignGate id={campaignId} title="Quyên góp tiền">
        {(c) => <DonateForm campaign={c} />}
      </CampaignGate>
    </RequireAuth>
  );
}

export function PledgeScreen({ campaignId, itemId }: { campaignId: number; itemId?: number }) {
  return (
    <RequireAuth>
      <CampaignGate id={campaignId} title="Quyên góp hiện vật">
        {(c) => <PledgeForm campaign={c} initialItemId={itemId} />}
      </CampaignGate>
    </RequireAuth>
  );
}
