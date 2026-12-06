"use client";

/**
 * D06 – Admin quản lý khoản chi (UC04 – phía Admin).
 * - Ghi nhận khoản chi kèm chứng từ; có bước xác nhận vì khoản chi KHÔNG sửa/xoá được.
 * - Ghi sai → huỷ kèm lý do (vẫn lưu để đối soát, không tính vào tổng chi).
 * - Bật/tắt công khai chứng từ (chứng từ có thông tin cá nhân → để ẩn).
 * Backend vẫn kiểm tra mọi quy tắc (số dư, ngày chi, loại file, quyền Admin).
 */

import Link from "next/link";
import { useState, type FormEvent } from "react";

import {
  Alert,
  Badge,
  Button,
  Checkbox,
  EmptyState,
  ErrorAlert,
  FormField,
  Input,
  LoadingBlock,
  Pagination,
  Select,
  StatusBadge,
  Textarea,
  useToast,
} from "@/components/ui";
import { isApiError } from "@/lib/api/client";
import { extOf, saveBlob, todayVN } from "@/lib/api/donations";
import {
  expensesApi,
  financeApi,
  RECEIPT_ACCEPT,
  type CampaignFinance,
  type Expense,
  type ExpenseStatus,
} from "@/lib/api/finance";
import { toInt } from "@/lib/campaignForm";
import { EMPTY_EXPENSE, EXPENSE_ERROR_FIELD, validateExpense, type ExpenseFormValues } from "@/lib/expenseForm";
import { formatDate, formatDateTime, formatVND } from "@/lib/format";
import { useFetch } from "@/lib/useFetch";
import { CampaignSelect } from "./CampaignSelect";

export function AdminExpenses() {
  const [showForm, setShowForm] = useState(false);
  const [campaignId, setCampaignId] = useState("");
  const [status, setStatus] = useState<ExpenseStatus | "">("");
  const [page, setPage] = useState(1);
  const [version, setVersion] = useState(0); // tăng sau mỗi thay đổi → tải lại danh sách + số dư

  const query = { campaign_id: Number(campaignId) || undefined, status: status || undefined, page, page_size: 20 };
  const list = useFetch(`admin-expenses:${JSON.stringify(query)}:${version}`, (s) => expensesApi.list(query, s));
  const balances = useFetch(`admin-expense-balances:${version}`, (s) => financeApi.campaigns(s));
  const changed = () => setVersion((v) => v + 1);

  return (
    <div className="space-y-6">
      {showForm ? (
        <NewExpenseForm
          campaigns={balances.data?.items}
          onClose={() => setShowForm(false)}
          onCreated={() => { setShowForm(false); setPage(1); changed(); }}
        />
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={() => setShowForm(true)}>+ Ghi nhận khoản chi</Button>
          <Link href="/finance" className="text-sm font-medium text-brand-700 hover:underline">
            Xem báo cáo công khai →
          </Link>
        </div>
      )}

      <section aria-label="Danh sách khoản chi" className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:max-w-2xl">
          <CampaignSelect value={campaignId} onChange={(v) => { setCampaignId(v); setPage(1); }} />
          <Select aria-label="Trạng thái khoản chi" value={status}
                  onChange={(e) => { setStatus(e.target.value as typeof status); setPage(1); }}>
            <option value="">Mọi trạng thái</option>
            <option value="recorded">Đã ghi nhận</option>
            <option value="voided">Đã huỷ</option>
          </Select>
        </div>

        {list.error ? (
          <ErrorAlert error={list.error} title="Không tải được danh sách khoản chi" onRetry={list.reload} />
        ) : !list.data ? (
          <LoadingBlock />
        ) : list.data.total === 0 ? (
          <EmptyState icon="🧾" title="Chưa có khoản chi phù hợp"
                      description="Bấm “Ghi nhận khoản chi” để thêm khoản chi kèm chứng từ." />
        ) : (
          <>
            <p className="text-sm text-muted">{list.data.total.toLocaleString("vi-VN")} khoản chi</p>
            <ul aria-busy={list.loading || undefined} className="space-y-3">
              {list.data.items.map((x) => <ExpenseCard key={x.id} expense={x} onChanged={changed} />)}
            </ul>
            <Pagination page={list.data.page} totalPages={list.data.total_pages} onChange={setPage} />
          </>
        )}
      </section>
    </div>
  );
}

// --- Ghi nhận khoản chi --------------------------------------------------------------------

function NewExpenseForm({
  campaigns,
  onClose,
  onCreated,
}: {
  campaigns: CampaignFinance[] | undefined;
  onClose: () => void;
  onCreated: () => void;
}) {
  const toast = useToast();
  const [v, setV] = useState<ExpenseFormValues>(EMPTY_EXPENSE);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [apiError, setApiError] = useState<unknown>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const today = todayVN();

  const selected = campaigns?.find((c) => String(c.campaign.id) === v.campaign_id);
  const set = <K extends keyof ExpenseFormValues>(key: K, value: ExpenseFormValues[K]) => {
    setV((old) => ({ ...old, [key]: value }));
    setErrors((old) => {
      const rest = { ...old };
      delete rest[key];
      return rest;
    });
  };

  function review(e: FormEvent) {
    e.preventDefault();
    setApiError(null);
    const found = validateExpense(v, today, selected?.balance);
    setErrors(found);
    if (Object.keys(found).length === 0) setConfirming(true);
  }

  async function save() {
    setBusy(true);
    setApiError(null);
    try {
      const x = await expensesApi.create({
        campaign_id: Number(v.campaign_id), amount: toInt(v.amount)!, spent_on: v.spent_on,
        description: v.description.trim(), category: v.category.trim(), payee: v.payee.trim(),
        receipt_public: v.receipt_public, file: v.file!,
      });
      toast.success(`Đã ghi nhận khoản chi ${x.ref}`);
      onCreated();
    } catch (err) {
      setConfirming(false);
      const field = isApiError(err) ? EXPENSE_ERROR_FIELD[err.code] : undefined;
      if (isApiError(err) && field) setErrors({ [field]: err.message });
      else if (isApiError(err) && err.status === 422) setErrors(err.fieldErrors);
      else setApiError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={review} noValidate aria-label="Ghi nhận khoản chi"
          className="space-y-4 rounded-xl border border-line bg-surface p-4 sm:p-6">
      <h2 className="font-semibold text-ink">Ghi nhận khoản chi</h2>
      <ErrorAlert error={apiError} title="Không ghi nhận được khoản chi" />

      <fieldset disabled={confirming || busy} className="grid gap-4 sm:grid-cols-2">
        <FormField label="Chiến dịch" required error={errors.campaign_id} className="sm:col-span-2"
                   hint={selected ? `Số dư hiện tại: ${formatVND(selected.balance)} (đã thu ${formatVND(selected.total_income)} − đã chi ${formatVND(selected.total_expense)})` : "Chỉ chiến dịch đã công khai"}>
          <Select value={v.campaign_id} onChange={(e) => set("campaign_id", e.target.value)}>
            <option value="">— Chọn chiến dịch —</option>
            {campaigns?.map((c) => (
              <option key={c.campaign.id} value={c.campaign.id}>
                #{c.campaign.id} – {c.campaign.title} (số dư {formatVND(c.balance)})
              </option>
            ))}
          </Select>
        </FormField>
        <FormField label="Số tiền (VND)" required error={errors.amount} hint="Số nguyên, vd. 1.500.000">
          <Input inputMode="numeric" value={v.amount} onChange={(e) => set("amount", e.target.value)} />
        </FormField>
        <FormField label="Ngày chi" required error={errors.spent_on}>
          <Input type="date" max={today} value={v.spent_on} onChange={(e) => set("spent_on", e.target.value)} />
        </FormField>
        <FormField label="Nội dung chi" required error={errors.description} className="sm:col-span-2"
                   hint="Hiển thị công khai – không ghi thông tin cá nhân của người nhận hỗ trợ">
          <Textarea rows={2} maxLength={500} value={v.description} onChange={(e) => set("description", e.target.value)} />
        </FormField>
        <FormField label="Đơn vị nhận tiền" error={errors.payee} hint="Bệnh viện, cửa hàng… (công khai)">
          <Input maxLength={200} value={v.payee} onChange={(e) => set("payee", e.target.value)} />
        </FormField>
        <FormField label="Danh mục" error={errors.category} hint="Tuỳ chọn, vd. y-te">
          <Input maxLength={50} value={v.category} onChange={(e) => set("category", e.target.value)} />
        </FormField>
        <FormField label="Chứng từ" required error={errors.file} hint="Hoá đơn, biên nhận: JPG, PNG hoặc PDF, tối đa 5 MB">
          <Input type="file" accept={RECEIPT_ACCEPT} className="py-1.5"
                 onChange={(e) => set("file", e.target.files?.[0] ?? null)} />
        </FormField>
        <div className="space-y-1 self-center">
          <Checkbox label="Công khai chứng từ" checked={v.receipt_public}
                    onChange={(e) => set("receipt_public", e.target.checked)} />
          <p className="text-xs text-muted">Chỉ bật khi chứng từ không có thông tin cá nhân (tên, SĐT, số CCCD…).</p>
        </div>
      </fieldset>

      {confirming ? (
        <Alert
          tone="warning"
          title="Xác nhận ghi nhận khoản chi"
          action={
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" loading={busy} onClick={save}>Xác nhận ghi nhận</Button>
              <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setConfirming(false)}>
                Quay lại sửa
              </Button>
            </div>
          }
        >
          Chi <strong>{formatVND(toInt(v.amount) ?? 0)}</strong> ngày {v.spent_on && formatDate(v.spent_on)} cho “
          {selected?.campaign.title}”. Khoản chi <strong>không sửa, không xoá được</strong>; nếu ghi sai chỉ có thể
          huỷ kèm lý do. Chứng từ {v.receipt_public ? "sẽ được công khai" : "không công khai"}.
        </Alert>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button type="submit">Ghi nhận</Button>
          <Button type="button" variant="ghost" onClick={onClose}>Đóng</Button>
        </div>
      )}
    </form>
  );
}

// --- Một khoản chi -------------------------------------------------------------------------

function ExpenseCard({ expense: x, onChanged }: { expense: Expense; onChanged: () => void }) {
  const toast = useToast();
  const [voiding, setVoiding] = useState(false);
  const [busy, setBusy] = useState(false);
  const voided = x.status === "voided";

  async function download() {
    try {
      const blob = await expensesApi.receipt(x.id);
      saveBlob(blob, x.receipt_name || `chung-tu-${x.ref}.${extOf(blob)}`);
    } catch (e) {
      toast.error(e);
    }
  }

  async function togglePublic() {
    setBusy(true);
    try {
      await expensesApi.setReceiptPublic(x.id, !x.receipt_public);
      toast.success(x.receipt_public ? `Đã ẩn chứng từ ${x.ref}` : `Đã công khai chứng từ ${x.ref}`);
      onChanged();
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className={"space-y-3 rounded-xl border border-line bg-surface p-4 " + (voided ? "opacity-80" : "")}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <p className="font-medium text-ink">
            <span className="font-mono text-sm text-muted">{x.ref}</span> ·{" "}
            <span className={voided ? "line-through" : ""}>{formatVND(x.amount)}</span> · {x.description}
          </p>
          <p className="text-sm text-muted">
            {x.campaign_title ?? `Chiến dịch #${x.campaign_id}`} · chi ngày {formatDate(x.spent_on)}
            {x.payee && ` · ${x.payee}`}
            {x.category && ` · ${x.category}`}
          </p>
          <p className="text-xs text-muted">
            Ghi bởi {x.created_by_name ?? `#${x.created_by}`} lúc {formatDateTime(x.created_at)}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {!voided && (
            <Badge tone={x.receipt_public ? "info" : "neutral"}>
              {x.receipt_public ? "Chứng từ công khai" : "Chứng từ ẩn"}
            </Badge>
          )}
          <StatusBadge status={x.status} />
        </div>
      </div>

      {voided && (
        <p className="text-sm text-muted">
          Huỷ lúc {x.voided_at && formatDateTime(x.voided_at)} · Lý do: {x.void_reason}
        </p>
      )}

      {voiding ? (
        <VoidForm expense={x} onCancel={() => setVoiding(false)}
                  onDone={() => { setVoiding(false); toast.success(`Đã huỷ khoản chi ${x.ref}`); onChanged(); }} />
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={download}>Tải chứng từ</Button>
          {!voided && (
            <>
              <Button size="sm" variant="outline" loading={busy} onClick={togglePublic}>
                {x.receipt_public ? "Ẩn chứng từ" : "Công khai chứng từ"}
              </Button>
              <Button size="sm" variant="ghost" className="text-red-700" onClick={() => setVoiding(true)}>
                Huỷ khoản chi…
              </Button>
            </>
          )}
        </div>
      )}
    </li>
  );
}

function VoidForm({ expense, onCancel, onDone }: { expense: Expense; onCancel: () => void; onDone: () => void }) {
  const [reason, setReason] = useState("");
  const [fieldError, setFieldError] = useState<string>();
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!reason.trim()) return setFieldError("Vui lòng nhập lý do huỷ");
    setBusy(true);
    setError(null);
    try {
      await expensesApi.void(expense.id, reason.trim());
      onDone();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-3 rounded-lg bg-canvas p-3">
      <ErrorAlert error={error} title="Không huỷ được khoản chi" />
      <FormField label={`Lý do huỷ ${expense.ref}`} required error={fieldError}
                 hint="Khoản đã huỷ không tính vào tổng chi, không hiện ở báo cáo công khai nhưng vẫn lưu để đối soát.">
        <Input maxLength={500} value={reason} onChange={(e) => { setReason(e.target.value); setFieldError(undefined); }} />
      </FormField>
      <div className="flex gap-2">
        <Button type="submit" size="sm" variant="danger" loading={busy}>Xác nhận huỷ</Button>
        <Button size="sm" variant="ghost" onClick={onCancel}>Đóng</Button>
      </div>
    </form>
  );
}
