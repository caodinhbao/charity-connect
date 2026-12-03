"use client";

import { Select } from "@/components/ui";
import { campaignsApi } from "@/lib/api/campaigns";
import { useFetch } from "@/lib/useFetch";

/** Ô chọn chiến dịch để lọc ở các trang Admin (Admin thấy cả bản nháp) */
export function CampaignSelect({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const { data } = useFetch("admin-campaign-options", (s) =>
    campaignsApi.list({ page_size: 100, sort: "newest" }, s),
  );
  return (
    <Select aria-label="Chiến dịch" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">Mọi chiến dịch</option>
      {data?.items.map((c) => (
        <option key={c.id} value={c.id}>#{c.id} – {c.title}</option>
      ))}
    </Select>
  );
}
