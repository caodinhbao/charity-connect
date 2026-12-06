"use client";

/**
 * C04 – Admin xác minh hồ sơ (UC03, WF05).
 * Trái: danh sách (lọc trạng thái – mặc định "Chờ xác minh", tìm theo mã/họ tên, phân trang).
 * Phải: chi tiết hồ sơ + minh chứng + lịch sử quyết định + khung quyết định.
 * Bộ lọc và hồ sơ đang mở nằm trên URL (?status=&q=&page=&id=) → chia sẻ link, nút Back đúng.
 * Quyết định có bước xác nhận; từ chối / yêu cầu bổ sung bắt buộc lý do. Backend ghi audit log.
 */

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";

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
  Pagination,
  Select,
  StatusBadge,
  Textarea,
  useToast,
} from "@/components/ui";
import { isApiError } from "@/lib/api/client";
import { saveBlob } from "@/lib/api/donations";
import { profilesApi } from "@/lib/api/profiles";
import {
  DECISIONS,
  parseReviewFilter,
  REVIEW_STATUSES,
  reviewQueryString,
  verificationApi,
  type Decision,
  type ReviewDetail,
  type ReviewFilter,
} from "@/lib/api/verification";
import { cn } from "@/lib/cn";
import { formatDateTime } from "@/lib/format";
import { useFetch } from "@/lib/useFetch";
import { formatSize } from "@/components/profiles/ProfileEditor";

export function AdminVerification() {
  const router = useRouter();
  const pathname = usePathname();
  const filter = parseReviewFilter(useSearchParams());
  const [version, setVersion] = useState(0); // tăng sau mỗi quyết định → tải lại danh sách + chi tiết
  const [search, setSearch] = useState(filter.q);
  useEffect(() => setSearch(filter.q), [filter.q]);

  const listKey = `review-list:${filter.status}:${filter.q}:${filter.page}:${version}`;
  const list = useFetch(listKey, (s) => verificationApi.list(filter, s));

  function href(next: Partial<ReviewFilter>): string {
    const q = reviewQueryString({ ...filter, ...next });
    return q ? `${pathname}?${q}` : pathname;
  }
  function go(next: Partial<ReviewFilter>) {
    router.push(href(next), { scroll: false });
  }
  function onSearch(e: FormEvent) {
    e.preventDefault();
    go({ q: search, page: 1, id: null });
  }

  return (
    <div className="grid gap-6 lg:grid-cols-5">
      <section aria-label="Danh sách hồ sơ" className="space-y-4 lg:col-span-2">
        <form role="search" aria-label="Lọc hồ sơ" onSubmit={onSearch} className="space-y-2">
          <Select aria-label="Lọc trạng thái" value={filter.status}
                  onChange={(e) => go({ status: e.target.value as ReviewFilter["status"], page: 1, id: null })}>
            {REVIEW_STATUSES.map((s) => <option key={s.value || "all"} value={s.value}>{s.label}</option>)}
          </Select>
          <div className="flex gap-2">
            <Input type="search" aria-label="Tìm theo mã hồ sơ hoặc họ tên" placeholder="Mã hồ sơ / họ tên…"
                   maxLength={100} value={search} onChange={(e) => setSearch(e.target.value)} />
            <Button type="submit" variant="outline" className="shrink-0">Tìm</Button>
          </div>
        </form>

        {list.error ? (
          <ErrorAlert error={list.error} title="Không tải được danh sách hồ sơ" onRetry={list.reload} />
        ) : !list.data ? (
          <LoadingBlock />
        ) : list.data.total === 0 ? (
          <EmptyState icon="🗂️" title="Không có hồ sơ phù hợp"
                      description={filter.status === "submitted" && !filter.q ? "Chưa có hồ sơ nào chờ xác minh." : "Thử đổi trạng thái hoặc từ khoá."} />
        ) : (
          <>
            <p className="text-sm text-muted">{list.data.total.toLocaleString("vi-VN")} hồ sơ · gửi sớm nhất lên trước</p>
            <ul aria-busy={list.loading || undefined} className="space-y-2">
              {list.data.items.map((p) => {
                const active = p.id === filter.id;
                return (
                  <li key={p.id}>
                    <Link
                      href={href({ id: p.id })}
                      scroll={false}
                      aria-current={active ? "true" : undefined}
                      className={cn(
                        "flex items-center justify-between gap-2 rounded-lg border p-3 text-sm transition-colors",
                        active ? "border-brand-500 bg-brand-50" : "border-line bg-surface hover:border-brand-300",
                      )}
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-medium text-ink">
                          #{p.id} – {p.full_name ?? "(chưa có tên)"}
                        </span>
                        <span className="block text-xs text-muted">
                          {p.submitted_at ? `Gửi ${formatDateTime(p.submitted_at)}` : `Cập nhật ${formatDateTime(p.updated_at)}`}
                        </span>
                      </span>
                      <StatusBadge status={p.status} />
                    </Link>
                  </li>
                );
              })}
            </ul>
            <Pagination page={list.data.page} totalPages={list.data.total_pages}
                        onChange={(page) => go({ page })} />
          </>
        )}
        <p className="text-xs text-muted">Chỉ Admin xem được thông tin riêng tư và minh chứng của hồ sơ.</p>
      </section>

      <section aria-label="Chi tiết hồ sơ" className="lg:col-span-3">
        {filter.id ? (
          <ProfileReview key={filter.id} id={filter.id} version={version}
                         onDecided={() => setVersion((v) => v + 1)} />
        ) : (
          <Card>
            <EmptyState icon="👈" title="Chọn một hồ sơ để xem chi tiết"
                        description="Kiểm tra thông tin, minh chứng rồi phê duyệt, yêu cầu bổ sung hoặc từ chối." />
          </Card>
        )}
      </section>
    </div>
  );
}

// --- Chi tiết + quyết định ------------------------------------------------------------------

function ProfileReview({ id, version, onDecided }: { id: number; version: number; onDecided: () => void }) {
  const toast = useToast();
  const ref = useRef<HTMLDivElement>(null);
  const { data: p, error, reload } = useFetch(`review:${id}:${version}`, (s) => verificationApi.get(id, s));

  // Điện thoại: danh sách nằm trên → cuộn xuống chi tiết khi chọn hồ sơ
  useEffect(() => {
    if (typeof window !== "undefined" && window.innerWidth < 1024) ref.current?.scrollIntoView?.({ block: "start" });
  }, []);

  async function download(documentId: number, name: string) {
    try {
      saveBlob(await profilesApi.document(id, documentId), name);
    } catch (e) {
      toast.error(e);
    }
  }

  let body;
  if (error) {
    body = isApiError(error) && error.status === 404
      ? <Alert tone="warning" title="Không tìm thấy hồ sơ">Hồ sơ không tồn tại hoặc còn là bản nháp.</Alert>
      : <ErrorAlert error={error} title="Không tải được hồ sơ" onRetry={reload} />;
  } else if (!p) {
    body = <LoadingBlock label="Đang tải hồ sơ…" />;
  } else {
    body = (
      <div className="space-y-4">
        <Card>
          <CardHeader
            title={`Hồ sơ #${p.id}`}
            description={p.submitted_at ? `Gửi lúc ${formatDateTime(p.submitted_at)}` : undefined}
            action={<StatusBadge status={p.status} />}
          />
          <CardBody className="space-y-4">
            <dl className="space-y-3 text-sm">
              <Row label="Họ tên">{p.full_name}</Row>
              <Row label="Số điện thoại">{p.phone}</Row>
              <Row label="Địa chỉ">{p.address}</Row>
              <Row label="Mô tả hoàn cảnh"><span className="whitespace-pre-line">{p.situation}</span></Row>
              <Row label="Nhu cầu hỗ trợ"><span className="whitespace-pre-line">{p.support_needs}</span></Row>
            </dl>
            <div>
              <h3 className="mb-2 text-sm font-semibold text-ink">Giấy tờ và minh chứng</h3>
              {p.documents.length === 0 ? (
                <p className="text-sm text-muted">Không có minh chứng.</p>
              ) : (
                <ul className="divide-y divide-line rounded-lg border border-line">
                  {p.documents.map((d) => (
                    <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                      <span className="min-w-0 break-all">📎 {d.original_name} <span className="text-muted">· {formatSize(d.size_bytes)}</span></span>
                      <Button size="sm" variant="ghost" onClick={() => download(d.id, d.original_name)}
                              aria-label={`Tải ${d.original_name}`}>Tải về</Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </CardBody>
        </Card>

        {p.status === "submitted" ? (
          <DecisionPanel profile={p} onDecided={onDecided} onStale={reload} />
        ) : (
          <Alert tone={p.status === "approved" ? "success" : p.status === "rejected" ? "error" : "info"}
                 title={p.status === "need_more_info" ? "Đang chờ người nộp bổ sung" : "Đã có quyết định"}
                 action={p.status === "approved" && (
                   <ButtonLink href={`/admin/campaigns/new?profile=${p.id}`} size="sm">Tạo chiến dịch</ButtonLink>
                 )}>
            {p.status === "need_more_info"
              ? "Hồ sơ sẽ quay lại danh sách Chờ xác minh khi người nộp gửi lại."
              : "Chỉ quyết định được hồ sơ đang chờ xác minh."}
            {p.review_note && <> Ghi chú: {p.review_note}</>}
          </Alert>
        )}

        <History profile={p} />
      </div>
    );
  }
  return <div ref={ref} className="scroll-mt-20">{body}</div>;
}

function DecisionPanel({ profile, onDecided, onStale }: { profile: ReviewDetail; onDecided: () => void; onStale: () => void }) {
  const toast = useToast();
  const [note, setNote] = useState("");
  const [noteError, setNoteError] = useState<string>();
  const [pending, setPending] = useState<Decision | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  function choose(d: Decision) {
    setError(null);
    if (DECISIONS[d].noteRequired && !note.trim()) {
      setNoteError("Phải ghi lý do khi từ chối hoặc yêu cầu bổ sung");
      return;
    }
    setNoteError(undefined);
    setPending(d);
  }

  async function confirm() {
    if (!pending) return;
    setBusy(true);
    try {
      await verificationApi.decide(profile.id, pending, note);
      toast.success(`${DECISIONS[pending].done} hồ sơ #${profile.id}`);
      onDecided();
    } catch (e) {
      setPending(null);
      if (isApiError(e) && e.code === "profile_status_changed") {
        toast.error(e);
        onStale(); // Admin khác đã xử lý → tải lại để thấy trạng thái mới
      } else if (isApiError(e) && e.status === 422) {
        setNoteError(Object.values(e.fieldErrors)[0] ?? e.message);
      } else {
        setError(e);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader title="Quyết định xác minh" />
      <CardBody className="space-y-3">
        <ErrorAlert error={error} title="Không lưu được quyết định" />
        <FormField label="Lý do / ghi chú xử lý" error={noteError}
                   hint="Bắt buộc khi từ chối hoặc yêu cầu bổ sung. Người nộp hồ sơ sẽ thấy nội dung này.">
          <Textarea rows={3} maxLength={2000} value={note} disabled={pending !== null}
                    placeholder="Nhập lý do khi từ chối hoặc yêu cầu bổ sung"
                    onChange={(e) => { setNote(e.target.value); setNoteError(undefined); }} />
        </FormField>

        {pending ? (
          <Alert
            tone={pending === "reject" ? "error" : "warning"}
            title={`Xác nhận: ${DECISIONS[pending].label.toLowerCase()} hồ sơ #${profile.id}?`}
            action={
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant={pending === "reject" ? "danger" : "primary"} loading={busy} onClick={confirm}>
                  Xác nhận
                </Button>
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => setPending(null)}>Quay lại</Button>
              </div>
            }
          >
            {pending === "approve"
              ? "Hồ sơ được duyệt sẽ dùng được để lập chiến dịch gây quỹ."
              : pending === "reject"
                ? "Hồ sơ bị từ chối không gửi lại được."
                : "Người nộp sẽ sửa và gửi lại hồ sơ."}
            {note.trim() && <> Ghi chú: “{note.trim()}”.</>}
          </Alert>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => choose("approve")}>Phê duyệt</Button>
            <Button variant="outline" onClick={() => choose("request_info")}>Yêu cầu bổ sung</Button>
            <Button variant="danger" onClick={() => choose("reject")}>Từ chối hồ sơ</Button>
          </div>
        )}
        <p className="text-xs text-muted">Quyết định được xác nhận trước khi lưu và ghi vào nhật ký (audit log).</p>
      </CardBody>
    </Card>
  );
}

function History({ profile: p }: { profile: ReviewDetail }) {
  if (p.decisions.length === 0) return null;
  return (
    <Card>
      <CardHeader title="Lịch sử xác minh" />
      <CardBody>
        <ol className="space-y-3 text-sm">
          {[...p.decisions].reverse().map((d) => (
            <li key={d.id} className="border-l-2 border-line pl-3">
              <p className="font-medium text-ink">
                {DECISIONS[d.decision].done} <span className="font-normal text-muted">· Admin #{d.admin_id} · {formatDateTime(d.created_at)}</span>
              </p>
              {d.note && <p className="text-muted">{d.note}</p>}
            </li>
          ))}
        </ol>
      </CardBody>
    </Card>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 sm:grid-cols-[9rem_1fr]">
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0 break-words text-ink">{children || <span className="text-muted">—</span>}</dd>
    </div>
  );
}
