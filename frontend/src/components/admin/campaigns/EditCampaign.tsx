"use client";

/**
 * S-C05 (sửa) + S-C06 (công khai / đóng):
 *  - draft: sửa mọi trường, ảnh bìa, "Công khai" (có xác nhận).
 *  - published: chỉ sửa mô tả + nổi bật (FR-CAM-04), ảnh bìa, "Đóng chiến dịch" kèm lý do.
 *  - closed: chỉ xem.
 */

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";

import {
  Alert,
  Button,
  ButtonLink,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  ErrorAlert,
  FormField,
  Input,
  LoadingBlock,
  ProgressBar,
  StatusBadge,
  Textarea,
  useToast,
} from "@/components/ui";
import { api, isApiError } from "@/lib/api/client";
import { adminCampaignsApi, type CampaignAdmin } from "@/lib/api/campaigns";
import { todayVN } from "@/lib/api/donations";
import {
  changedFields,
  formFromCampaign,
  PUBLISHED_EDITABLE,
  validateCampaign,
  type CampaignFormValues,
} from "@/lib/campaignForm";
import { formatDateTime, formatVND } from "@/lib/format";
import { useFetch } from "@/lib/useFetch";
import { CampaignForm } from "./CampaignForm";

export function EditCampaign({ id }: { id: number }) {
  const { data, error, reload } = useFetch(`admin-campaign:${id}`, (s) => adminCampaignsApi.get(id, s));
  const [campaign, setCampaign] = useState<CampaignAdmin | null>(null);
  useEffect(() => setCampaign(data ?? null), [data]);

  if (error) {
    if (isApiError(error) && error.status === 404) {
      return <EmptyState icon="🔍" title="Không tìm thấy chiến dịch"
                         action={<ButtonLink href="/admin/campaigns" variant="outline">Về danh sách</ButtonLink>} />;
    }
    return <ErrorAlert error={error} title="Không tải được chiến dịch" onRetry={reload} />;
  }
  if (!campaign) return <LoadingBlock />;
  return <Editor key={campaign.updated_at} campaign={campaign} onSaved={setCampaign} />;
}

function Editor({ campaign: c, onSaved }: { campaign: CampaignAdmin; onSaved: (c: CampaignAdmin) => void }) {
  const toast = useToast();
  const original = formFromCampaign(c);
  const [values, setValues] = useState<CampaignFormValues>(original);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<unknown>(null);
  const [saving, setSaving] = useState(false);

  const stored = c.stored_status;
  const readOnly = stored === "closed";
  const allowed = stored === "published" ? PUBLISHED_EDITABLE : undefined;
  const locked = (f: keyof CampaignFormValues) => readOnly || (allowed ? !allowed.has(f) : false);
  const changes = changedFields(original, values, allowed);
  const dirty = Object.keys(changes).length > 0;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!dirty || saving) return;
    setFormError(null);
    // Chỉ chặn "ngày kết thúc đã qua" khi đang đổi ngày
    const found = validateCampaign(values, todayVN(), "end_date" in changes || "start_date" in changes);
    const relevant = Object.fromEntries(Object.entries(found).filter(([k]) => !locked(k.split(".")[0] as keyof CampaignFormValues)));
    setErrors(relevant);
    if (Object.keys(relevant).length) return;

    setSaving(true);
    try {
      const updated = await adminCampaignsApi.update(c.id, changes);
      toast.success("Đã lưu thay đổi");
      onSaved(updated);
    } catch (err) {
      if (isApiError(err) && err.status === 422) setErrors(err.fieldErrors);
      else if (isApiError(err) && (err.code === "invalid_dates" || err.code === "end_date_in_past")) {
        setErrors({ end_date: err.message });
      } else setFormError(err);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={c.status} />
          {c.status !== stored && <span className="text-xs text-muted">(đã quá ngày kết thúc)</span>}
          <span className="text-sm text-muted">Hồ sơ #{c.profile_id} · cập nhật {formatDateTime(c.updated_at)}</span>
        </div>
        {stored !== "draft" && (
          <Link href={`/campaigns/${c.id}`} className="text-sm font-medium text-brand-700 hover:underline">
            Xem trang công khai →
          </Link>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <form onSubmit={onSubmit} noValidate className="space-y-5 lg:col-span-2">
          {stored === "published" && (
            <Alert tone="info">Chiến dịch đã công khai: chỉ sửa được mô tả và đánh dấu nổi bật.</Alert>
          )}
          {readOnly && (
            <Alert tone="info" title="Chiến dịch đã đóng">
              {c.closed_reason ? `Lý do: ${c.closed_reason}. ` : ""}Không sửa được nữa.
            </Alert>
          )}
          <ErrorAlert error={formError} title="Chưa lưu được" />
          <CampaignForm values={values} onChange={setValues} errors={errors} locked={locked} showFeatured />
          {!readOnly && (
            <div className="flex flex-wrap justify-end gap-2">
              {dirty && <Button variant="ghost" onClick={() => { setValues(original); setErrors({}); }}>Huỷ thay đổi</Button>}
              <Button type="submit" loading={saving} disabled={!dirty}>Lưu thay đổi</Button>
            </div>
          )}
        </form>

        <aside className="space-y-4">
          <Card>
            <CardBody className="space-y-2">
              <p className="text-xl font-bold text-brand-700">{formatVND(c.raised_amount)}</p>
              <p className="text-sm text-muted">/ {formatVND(c.goal_amount)}</p>
              <ProgressBar percent={c.progress_percent} />
            </CardBody>
          </Card>
          <CoverEditor campaign={c} disabled={readOnly} dirty={dirty} onSaved={onSaved} />
          {stored === "draft" && <PublishBox campaign={c} dirty={dirty} onDone={onSaved} />}
          {stored === "published" && <CloseBox campaign={c} onDone={onSaved} />}
        </aside>
      </div>
    </div>
  );
}

/** Ảnh bìa: tải qua API kèm token (bản nháp khách không xem được nên <img src> thường bị 404) */
function CoverEditor({ campaign: c, disabled, dirty, onSaved }: {
  campaign: CampaignAdmin; disabled: boolean; dirty: boolean; onSaved: (c: CampaignAdmin) => void;
}) {
  const toast = useToast();
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    if (!c.cover_url) return setPreview(null);
    let url: string | null = null;
    let alive = true;
    api.get<Blob>(c.cover_url).then(
      (blob) => {
        if (!alive) return;
        url = URL.createObjectURL(blob);
        setPreview(url);
      },
      () => alive && setPreview(null),
    );
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [c.cover_url, c.updated_at]);

  async function upload(file: File | undefined) {
    if (!file) return;
    setError(undefined);
    if (!["image/jpeg", "image/png"].includes(file.type)) return setError("Chỉ nhận ảnh JPG, PNG");
    if (file.size > 5 * 1024 * 1024) return setError("Ảnh tối đa 5 MB");
    setBusy(true);
    try {
      onSaved(await adminCampaignsApi.setCover(c.id, file));
      toast.success("Đã cập nhật ảnh bìa");
    } catch (e) {
      setError(isApiError(e) ? e.message : "Không tải ảnh lên được");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader title="Ảnh bìa" />
      <CardBody className="space-y-3">
        <div className="aspect-[16/9] overflow-hidden rounded-lg bg-brand-50">
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview} alt="Ảnh bìa hiện tại" className="h-full w-full object-cover" />
          ) : (
            <div className="grid h-full place-items-center text-sm text-muted">Chưa có ảnh bìa</div>
          )}
        </div>
        {!disabled && dirty && (
          <p className="text-sm text-amber-700">Lưu thay đổi ở form trước khi đổi ảnh bìa.</p>
        )}
        {!disabled && !dirty && (
          <FormField label={c.cover_url ? "Thay ảnh" : "Tải ảnh lên"} error={error} hint="JPG/PNG, tối đa 5 MB">
            <Input type="file" accept="image/jpeg,image/png" className="py-1.5" disabled={busy}
                   onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ""; }} />
          </FormField>
        )}
      </CardBody>
    </Card>
  );
}

function PublishBox({ campaign: c, dirty, onDone }: { campaign: CampaignAdmin; dirty: boolean; onDone: (c: CampaignAdmin) => void }) {
  const toast = useToast();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function publish() {
    setBusy(true);
    setError(null);
    try {
      onDone(await adminCampaignsApi.publish(c.id));
      toast.success("Đã công khai chiến dịch");
    } catch (e) {
      setError(e);
      setConfirming(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader title="Công khai" />
      <CardBody className="space-y-3">
        <ErrorAlert error={error} title="Chưa công khai được" />
        <p className="text-sm text-muted">
          Sau khi công khai, mọi người xem được và bắt đầu nhận quyên góp. Không sửa được mục tiêu, ngày, hiện vật nữa.
        </p>
        {dirty ? (
          <p className="text-sm text-amber-700">Lưu thay đổi trước khi công khai.</p>
        ) : confirming ? (
          <div className="flex gap-2">
            <Button loading={busy} onClick={publish}>Xác nhận công khai</Button>
            <Button variant="ghost" onClick={() => setConfirming(false)}>Không</Button>
          </div>
        ) : (
          <Button block onClick={() => setConfirming(true)}>Công khai</Button>
        )}
      </CardBody>
    </Card>
  );
}

function CloseBox({ campaign: c, onDone }: { campaign: CampaignAdmin; onDone: (c: CampaignAdmin) => void }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [fieldError, setFieldError] = useState<string>();

  async function close(e: FormEvent) {
    e.preventDefault();
    if (!reason.trim()) return setFieldError("Vui lòng nhập lý do đóng");
    setBusy(true);
    setError(null);
    try {
      onDone(await adminCampaignsApi.close(c.id, reason.trim()));
      toast.success("Đã đóng chiến dịch");
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader title="Đóng chiến dịch" />
      <CardBody className="space-y-3">
        <ErrorAlert error={error} title="Chưa đóng được" />
        <p className="text-sm text-muted">Chiến dịch vẫn xem được nhưng không nhận quyên góp mới. Không mở lại được.</p>
        {open ? (
          <form onSubmit={close} noValidate className="space-y-3">
            <FormField label="Lý do đóng" required error={fieldError}>
              <Textarea rows={3} maxLength={1000} value={reason} onChange={(e) => { setReason(e.target.value); setFieldError(undefined); }} />
            </FormField>
            <div className="flex gap-2">
              <Button type="submit" variant="danger" loading={busy}>Xác nhận đóng</Button>
              <Button variant="ghost" onClick={() => setOpen(false)}>Không</Button>
            </div>
          </form>
        ) : (
          <Button variant="outline" block onClick={() => setOpen(true)}>Đóng chiến dịch…</Button>
        )}
      </CardBody>
    </Card>
  );
}
