"use client";

/**
 * S-C05 (tạo mới) – UC05 bước 1–6:
 *  1. Chọn hồ sơ đã duyệt chưa có chiến dịch đang mở (BR-C01).
 *  2. Điền form → "Lưu nháp" → sang trang sửa để thêm ảnh bìa và công khai.
 */

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";

import {
  Alert,
  Button,
  ButtonLink,
  Card,
  CardBody,
  EmptyState,
  ErrorAlert,
  LoadingBlock,
  useToast,
} from "@/components/ui";
import { isApiError } from "@/lib/api/client";
import { adminCampaignsApi, type EligibleProfile } from "@/lib/api/campaigns";
import { todayVN } from "@/lib/api/donations";
import { emptyForm, toInput, validateCampaign, type CampaignFormValues } from "@/lib/campaignForm";
import { cn } from "@/lib/cn";
import { useFetch } from "@/lib/useFetch";
import { CampaignForm } from "./CampaignForm";

/** `profileId`: chọn sẵn hồ sơ (từ trang duyệt hồ sơ → "Tạo chiến dịch từ hồ sơ này") */
export function NewCampaign({ profileId }: { profileId?: number }) {
  const router = useRouter();
  const toast = useToast();
  const profiles = useFetch("eligible-profiles", (s) => adminCampaignsApi.eligibleProfiles(s));

  const [profile, setProfile] = useState<EligibleProfile | null>(null);
  const [values, setValues] = useState<CampaignFormValues>(() => emptyForm(todayVN()));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<unknown>(null);
  const [saving, setSaving] = useState(false);

  function choose(p: EligibleProfile) {
    setProfile(p);
    // Điền sẵn nhu cầu hỗ trợ (thông tin công khai) – Admin cần đọc lại, bỏ dữ liệu riêng tư nếu có
    setValues((v) => ({ ...v, description: v.description || (p.support_needs ?? "") }));
  }

  // Chọn sẵn hồ sơ một lần khi danh sách hồ sơ đủ điều kiện tải xong
  const [preselected, setPreselected] = useState(false);
  useEffect(() => {
    if (preselected || !profileId || !profiles.data) return;
    setPreselected(true);
    const found = profiles.data.find((p) => p.id === profileId);
    if (found) choose(found);
  }, [profiles.data, profileId, preselected]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!profile || saving) return;
    setFormError(null);
    const found = validateCampaign(values, todayVN());
    setErrors(found);
    if (Object.keys(found).length) return;

    setSaving(true);
    try {
      const c = await adminCampaignsApi.create({ ...toInput(values), profile_id: profile.id });
      toast.success("Đã lưu nháp chiến dịch");
      router.push(`/admin/campaigns/${c.id}`);
    } catch (err) {
      if (isApiError(err) && err.status === 422) setErrors(err.fieldErrors);
      else if (isApiError(err) && err.code === "end_date_in_past") setErrors({ end_date: err.message });
      else setFormError(err);
      setSaving(false);
    }
  }

  if (profiles.error) {
    return <ErrorAlert error={profiles.error} title="Không tải được hồ sơ" onRetry={profiles.reload} />;
  }
  if (!profiles.data) return <LoadingBlock />;

  if (!profile) {
    if (profiles.data.length === 0) {
      return (
        <EmptyState
          icon="📋"
          title="Chưa có hồ sơ nào đủ điều kiện"
          description="Chỉ tạo chiến dịch từ hồ sơ đã được duyệt và chưa có chiến dịch đang mở."
          action={<ButtonLink href="/admin/campaigns" variant="outline">Về danh sách chiến dịch</ButtonLink>}
        />
      );
    }
    return (
      <div className="space-y-3">
        <p className="text-sm text-muted">Bước 1/2 – Chọn hồ sơ đã duyệt:</p>
        <ul className="grid gap-3 sm:grid-cols-2">
          {profiles.data.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => choose(p)}
                      className="h-full w-full rounded-xl border border-line bg-surface p-4 text-left hover:border-brand-300">
                <span className="block font-medium text-ink">Hồ sơ #{p.id}{p.full_name && ` – ${p.full_name}`}</span>
                <span className="mt-1 line-clamp-3 block text-sm text-muted">{p.support_needs ?? "Chưa ghi nhu cầu hỗ trợ"}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-6 lg:grid-cols-3">
      <div className="space-y-5 lg:col-span-2">
        <ErrorAlert error={formError} title="Chưa lưu được chiến dịch" />
        <CampaignForm values={values} onChange={setValues} errors={errors} />
      </div>
      <aside className="space-y-4">
        <Card>
          <CardBody className="space-y-2">
            <p className="text-sm text-muted">Bước 2/2 – Từ hồ sơ</p>
            <p className="font-medium text-ink">Hồ sơ #{profile.id}{profile.full_name && ` – ${profile.full_name}`}</p>
            <button type="button" onClick={() => setProfile(null)} className="text-sm font-medium text-brand-700 hover:underline">
              Chọn hồ sơ khác
            </button>
          </CardBody>
        </Card>
        <Alert tone="warning">
          Mô tả công khai ai cũng xem được. Kiểm tra kỹ, không để lộ thông tin riêng tư của người nhận.
        </Alert>
        <div className={cn("flex flex-col gap-2")}>
          <Button type="submit" loading={saving} block>Lưu nháp</Button>
          <ButtonLink href="/admin/campaigns" variant="ghost" block>Huỷ</ButtonLink>
        </div>
        <p className="text-xs text-muted">Sau khi lưu nháp, bạn thêm ảnh bìa và bấm Công khai.</p>
      </aside>
    </form>
  );
}
