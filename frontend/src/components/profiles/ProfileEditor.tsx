"use client";

/**
 * C02 – Form hồ sơ hoàn cảnh (UC02, WF03): tạo mới / sửa bản nháp / bổ sung khi Admin yêu cầu.
 *
 * - "Lưu bản nháp": tạo (lần đầu) hoặc sửa các ô đã đổi, rồi tải lên các minh chứng đang chờ.
 * - "Gửi hồ sơ": kiểm tra đủ trường bắt buộc + ≥ 1 minh chứng → lưu → gửi → sang trang trạng thái.
 * - Lần lưu đầu ở /profiles/new đổi URL thành /profiles/<id>/edit (không tải lại trang) →
 *   bấm lần nữa không tạo hồ sơ trùng.
 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";

import {
  Alert,
  Button,
  ButtonLink,
  Card,
  CardBody,
  CardHeader,
  ErrorAlert,
  FormField,
  Input,
  LoadingBlock,
  StatusBadge,
  Textarea,
  useToast,
} from "@/components/ui";
import { isApiError } from "@/lib/api/client";
import { saveBlob } from "@/lib/api/donations";
import {
  EDITABLE,
  MAX_DOCUMENTS,
  profilesApi,
  type Profile,
  type ProfileFields,
} from "@/lib/api/profiles";
import {
  changedFields,
  DOC_ACCEPT,
  EMPTY_PROFILE,
  fieldsOf,
  missingToErrors,
  PROFILE_LIMITS,
  validateDocument,
  validateProfile,
} from "@/lib/profileForm";
import { useFetch } from "@/lib/useFetch";

type Errors = Record<string, string>;

export function ProfileEditor({ profileId }: { profileId?: number }) {
  const loaded = useFetch(profileId ? `profile:${profileId}` : null, (s) => profilesApi.get(profileId!, s));

  if (!profileId) return <EditorForm initial={null} />;
  if (loaded.error) {
    return <ErrorAlert error={loaded.error} title="Không tải được hồ sơ" onRetry={loaded.reload} />;
  }
  if (!loaded.data) return <LoadingBlock label="Đang tải hồ sơ…" />;
  if (!EDITABLE.includes(loaded.data.status)) {
    return (
      <Alert
        tone="info"
        title="Hồ sơ này không sửa được nữa"
        action={<ButtonLink href={`/profiles/${loaded.data.id}`} size="sm" variant="outline">Xem trạng thái</ButtonLink>}
      >
        Hồ sơ đã gửi và đang được xử lý. Bạn chỉ sửa được khi hồ sơ còn là bản nháp hoặc được yêu cầu bổ sung.
      </Alert>
    );
  }
  return <EditorForm initial={loaded.data} />;
}

function EditorForm({ initial }: { initial: Profile | null }) {
  const router = useRouter();
  const toast = useToast();
  const [saved, setSaved] = useState<Profile | null>(initial);
  const [values, setValues] = useState<ProfileFields>(initial ? fieldsOf(initial) : EMPTY_PROFILE);
  const [pending, setPending] = useState<File[]>([]);
  const [errors, setErrors] = useState<Errors>({});
  const [apiError, setApiError] = useState<unknown>(null);
  const [busy, setBusy] = useState<"save" | "submit" | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const errorBox = useRef<HTMLDivElement>(null);

  const docCount = (saved?.documents.length ?? 0) + pending.length;

  // Sau mỗi lần bấm Lưu/Gửi có lỗi → focus ô lỗi đầu tiên. Chỉ theo lần bấm, KHÔNG theo `errors`:
  // gõ sửa một ô làm `errors` đổi, nếu focus lại thì con trỏ nhảy sang ô khác giữa chừng.
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!attempt) return;
    const first = Object.keys(errors)[0];
    if (first) document.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);
  useEffect(() => {
    if (apiError) errorBox.current?.scrollIntoView({ block: "center" });
  }, [apiError]);

  function set(key: keyof ProfileFields, value: string) {
    setValues((v) => ({ ...v, [key]: value }));
    setErrors((e) => {
      const rest = { ...e };
      delete rest[key];
      return rest;
    });
  }

  function addFiles(list: FileList | null) {
    const files = Array.from(list ?? []);
    if (fileInput.current) fileInput.current.value = "";
    const problems: string[] = [];
    const ok: File[] = [];
    for (const f of files) {
      const err = validateDocument(f);
      if (err) problems.push(err);
      else ok.push(f);
    }
    const room = MAX_DOCUMENTS - docCount;
    if (ok.length > room) problems.push(`Mỗi hồ sơ tối đa ${MAX_DOCUMENTS} minh chứng`);
    setPending((p) => [...p, ...ok.slice(0, Math.max(room, 0))]);
    setErrors((e) => {
      const rest = { ...e };
      delete rest.documents;
      return problems.length ? { ...rest, documents: problems.join(". ") } : rest;
    });
  }

  /** Tạo/sửa hồ sơ rồi tải lên minh chứng đang chờ. Trả hồ sơ mới nhất. */
  async function persist(): Promise<Profile> {
    let p = saved;
    if (!p) {
      const filled = Object.fromEntries(
        Object.entries(values).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v),
      ) as Partial<ProfileFields>;
      p = await profilesApi.create(filled);
      setSaved(p);
      // Đổi URL mà không tải lại trang (giữ minh chứng đang chờ)
      window.history.replaceState(null, "", `/profiles/${p.id}/edit`);
    } else {
      const diff = changedFields(fieldsOf(p), values);
      if (Object.keys(diff).length) {
        p = await profilesApi.update(p.id, diff);
        setSaved(p);
      }
    }
    for (const file of pending) {
      try {
        const doc = await profilesApi.upload(p.id, file);
        p = { ...p, documents: [...p.documents, doc] };
        setSaved(p);
        setPending((list) => list.filter((f) => f !== file));
      } catch (e) {
        const message = isApiError(e) ? e.message : "Tải lên thất bại";
        throw Object.assign(new Error(message), { field: "documents", detail: `${file.name}: ${message}` });
      }
    }
    return p;
  }

  function handleError(e: unknown) {
    const withField = e as { field?: string; detail?: string };
    if (withField.field) {
      setErrors({ [withField.field]: withField.detail ?? String(e) });
    } else if (isApiError(e) && e.code === "profile_incomplete") {
      setErrors(missingToErrors((e.details as { missing?: unknown } | null)?.missing));
    } else if (isApiError(e) && e.status === 422) {
      setErrors(e.fieldErrors);
    } else {
      setApiError(e);
      return;
    }
    setAttempt((n) => n + 1);
  }

  async function run(kind: "save" | "submit") {
    setApiError(null);
    const found = validateProfile(values, docCount, kind === "submit");
    setErrors(found);
    if (Object.keys(found).length) {
      setAttempt((n) => n + 1);
      return;
    }
    setBusy(kind);
    try {
      const p = await persist();
      if (kind === "save") {
        toast.success("Đã lưu bản nháp");
        return;
      }
      await profilesApi.submit(p.id);
      toast.success("Đã gửi hồ sơ – hồ sơ đang chờ xác minh");
      router.push(`/profiles/${p.id}`);
    } catch (e) {
      handleError(e);
    } finally {
      setBusy(null);
    }
  }

  async function removeDocument(id: number) {
    if (!saved) return;
    try {
      await profilesApi.removeDocument(saved.id, id);
      setSaved({ ...saved, documents: saved.documents.filter((d) => d.id !== id) });
      toast.success("Đã xoá minh chứng");
    } catch (e) {
      toast.error(e);
    }
  }

  async function download(id: number, name: string) {
    if (!saved) return;
    try {
      saveBlob(await profilesApi.document(saved.id, id), name);
    } catch (e) {
      toast.error(e);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void run("submit");
  }

  const disabled = busy !== null;

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <form onSubmit={onSubmit} noValidate aria-label="Hồ sơ cần hỗ trợ" className="space-y-6 lg:col-span-2">
        {saved?.status === "need_more_info" && (
          <Alert tone="warning" title="Admin yêu cầu bổ sung">
            {saved.review_note ?? "Vui lòng bổ sung thông tin hoặc minh chứng rồi gửi lại."}
          </Alert>
        )}
        <div ref={errorBox}>
          <ErrorAlert error={apiError} title="Không lưu được hồ sơ" />
        </div>

        <Card>
          <CardHeader
            title="Thông tin hồ sơ"
            action={saved && <StatusBadge status={saved.status} />}
            description={saved ? `Mã hồ sơ #${saved.id}` : "Các ô có dấu * bắt buộc khi gửi hồ sơ; lưu nháp thì chưa cần đủ."}
          />
          <CardBody className="grid gap-4 sm:grid-cols-2">
            <FormField label="Họ và tên" required error={errors.full_name}>
              <Input name="full_name" autoComplete="name" maxLength={PROFILE_LIMITS.full_name}
                     placeholder="Nhập họ và tên" value={values.full_name}
                     onChange={(e) => set("full_name", e.target.value)} />
            </FormField>
            <FormField label="Số điện thoại" required error={errors.phone}>
              <Input name="phone" type="tel" autoComplete="tel" maxLength={PROFILE_LIMITS.phone}
                     placeholder="Nhập số điện thoại" value={values.phone}
                     onChange={(e) => set("phone", e.target.value)} />
            </FormField>
            <FormField label="Địa chỉ liên hệ" required error={errors.address} className="sm:col-span-2">
              <Input name="address" autoComplete="street-address" maxLength={PROFILE_LIMITS.address}
                     placeholder="Nhập địa chỉ" value={values.address}
                     onChange={(e) => set("address", e.target.value)} />
            </FormField>
            <FormField label="Mô tả hoàn cảnh" required error={errors.situation} className="sm:col-span-2"
                       hint={`${values.situation.length.toLocaleString("vi-VN")}/${PROFILE_LIMITS.situation.toLocaleString("vi-VN")} ký tự`}>
              <Textarea name="situation" rows={6} maxLength={PROFILE_LIMITS.situation}
                        placeholder="Trình bày hoàn cảnh cần được hỗ trợ..." value={values.situation}
                        onChange={(e) => set("situation", e.target.value)} />
            </FormField>
            <FormField label="Nhu cầu hỗ trợ" required error={errors.support_needs} className="sm:col-span-2"
                       hint={`${values.support_needs.length.toLocaleString("vi-VN")}/${PROFILE_LIMITS.support_needs.toLocaleString("vi-VN")} ký tự`}>
              <Textarea name="support_needs" rows={4} maxLength={PROFILE_LIMITS.support_needs}
                        placeholder="Mô tả nhu cầu hỗ trợ..." value={values.support_needs}
                        onChange={(e) => set("support_needs", e.target.value)} />
            </FormField>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Minh chứng"
            description={`Ảnh (JPG, PNG) hoặc tài liệu PDF, tối đa 5 MB mỗi file, ${MAX_DOCUMENTS} file mỗi hồ sơ. Bắt buộc ít nhất 1 file khi gửi.`}
          />
          <CardBody className="space-y-3">
            {(saved?.documents.length ?? 0) + pending.length > 0 && (
              <ul aria-label="Danh sách minh chứng" className="divide-y divide-line rounded-lg border border-line">
                {saved?.documents.map((d) => (
                  <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                    <span className="min-w-0 break-all">📎 {d.original_name} <span className="text-muted">· {formatSize(d.size_bytes)}</span></span>
                    <span className="flex gap-1">
                      <Button type="button" size="sm" variant="ghost" onClick={() => download(d.id, d.original_name)}>Tải về</Button>
                      <Button type="button" size="sm" variant="ghost" className="text-red-700" disabled={disabled}
                              onClick={() => removeDocument(d.id)} aria-label={`Xoá ${d.original_name}`}>Xoá</Button>
                    </span>
                  </li>
                ))}
                {pending.map((f, i) => (
                  <li key={`${f.name}-${i}`} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                    <span className="min-w-0 break-all">⏳ {f.name} <span className="text-muted">· {formatSize(f.size)} · chưa tải lên</span></span>
                    <Button type="button" size="sm" variant="ghost" disabled={disabled}
                            onClick={() => setPending((p) => p.filter((x) => x !== f))} aria-label={`Bỏ ${f.name}`}>Bỏ</Button>
                  </li>
                ))}
              </ul>
            )}
            <FormField label="Tải lên minh chứng" error={errors.documents}
                       hint="File được tải lên khi bạn bấm Lưu bản nháp hoặc Gửi hồ sơ. Chỉ người có quyền xác minh xem được.">
              <Input ref={fileInput} name="documents" type="file" multiple accept={DOC_ACCEPT} className="py-1.5"
                     disabled={disabled || docCount >= MAX_DOCUMENTS}
                     onChange={(e) => addFiles(e.target.files)} />
            </FormField>
          </CardBody>
        </Card>

        <div className="flex flex-wrap gap-3">
          <Button type="button" variant="outline" loading={busy === "save"} disabled={disabled} onClick={() => run("save")}>
            Lưu bản nháp
          </Button>
          <Button type="submit" loading={busy === "submit"} disabled={disabled}>Gửi hồ sơ</Button>
          <Link href="/profiles" className="self-center text-sm text-muted hover:text-brand-700 hover:underline">
            Về danh sách hồ sơ
          </Link>
        </div>
      </form>

      <aside className="space-y-3">
        <Alert tone="info" title="Lưu ý">
          <ul className="list-disc space-y-1 pl-4">
            <li>Cung cấp thông tin trung thực và đầy đủ.</li>
            <li>Minh chứng chỉ được truy cập bởi người có quyền xác minh, không bao giờ công khai.</li>
            <li>Hồ sơ gửi thành công sẽ ở trạng thái chờ xác minh; sau khi gửi không sửa được, trừ khi Admin yêu cầu bổ sung.</li>
          </ul>
        </Alert>
      </aside>
    </div>
  );
}

export function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} MB`;
  return `${Math.max(1, Math.round(bytes / 1024)).toLocaleString("vi-VN")} KB`;
}
