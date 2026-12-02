/**
 * API client dùng chung cho mọi trang.
 *
 *   const page = await api.get<Page<Campaign>>("/api/v1/campaigns", { query: { page: 1 } });
 *   await api.post("/api/v1/profiles", body);
 *   await api.post(`/api/v1/profiles/${id}/documents`, formData);   // upload
 *
 * - Tự gắn `Authorization: Bearer <token>` nếu đã đăng nhập.
 * - Lỗi luôn ném `ApiError` (kể cả mất mạng) với `code` ổn định để xử lý theo mã,
 *   và `fieldErrors` để hiện lỗi ngay dưới ô nhập.
 * - 401 → xoá token (phiên hết hạn / token sai).
 */

import { tokenStore } from "@/lib/auth/token";
import type { ApiErrorBody, FieldErrorDetail } from "@/lib/api/types";

export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000").replace(
  /\/+$/,
  "",
);

const DEFAULT_MESSAGES: Record<string, string> = {
  network_error: "Không kết nối được máy chủ. Vui lòng kiểm tra mạng và thử lại.",
  timeout: "Máy chủ phản hồi quá lâu. Vui lòng thử lại.",
  internal_error: "Hệ thống đang gặp sự cố. Vui lòng thử lại sau.",
  http_error: "Có lỗi xảy ra. Vui lòng thử lại.",
};

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;

  constructor(status: number, code: string, message?: string, details: unknown = null) {
    super(message || DEFAULT_MESSAGES[code] || DEFAULT_MESSAGES.http_error);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }

  /** Lỗi theo trường: {"email": "…", "needed_items.0.quantity": "…"} (lấy lỗi đầu tiên mỗi trường) */
  get fieldErrors(): Record<string, string> {
    if (!Array.isArray(this.details)) return {};
    const result: Record<string, string> = {};
    for (const d of this.details as FieldErrorDetail[]) {
      if (d && typeof d.field === "string" && !(d.field in result)) result[d.field] = d.message;
    }
    return result;
  }
}

export function isApiError(e: unknown): e is ApiError {
  return e instanceof ApiError;
}

type QueryValue = string | number | boolean | null | undefined;

export interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** Object → JSON; FormData → multipart (trình duyệt tự đặt boundary) */
  body?: unknown;
  /** Bỏ qua giá trị null/undefined/"" */
  query?: Record<string, QueryValue>;
  /** false: không gửi token (vd. đăng nhập) */
  auth?: boolean;
  signal?: AbortSignal;
  timeoutMs?: number;
  headers?: Record<string, string>;
}

export function buildUrl(path: string, query?: Record<string, QueryValue>): string {
  const url = new URL(path.startsWith("http") ? path : `${API_URL}${path}`);
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== null && value !== undefined && value !== "") {
      url.searchParams.set(key, String(value));
    }
  }
  return url.toString();
}

async function parseError(res: Response): Promise<ApiError> {
  let body: Partial<ApiErrorBody> | null = null;
  try {
    body = await res.json();
  } catch {
    // Không phải JSON (proxy lỗi, 502…)
  }
  const err = body?.error;
  if (err && typeof err.code === "string") {
    return new ApiError(res.status, err.code, err.message, err.details ?? null);
  }
  return new ApiError(res.status, res.status >= 500 ? "internal_error" : "http_error");
}

export async function request<T = unknown>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = "GET", body, query, auth = true, signal, timeoutMs = 20_000 } = options;

  const headers: Record<string, string> = { Accept: "application/json", ...options.headers };
  let payload: BodyInit | undefined;
  if (body instanceof FormData) {
    payload = body;
  } else if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }
  const token = auth ? tokenStore.get() : null;
  if (token) headers.Authorization = `Bearer ${token}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort("timeout"), timeoutMs);
  const onAbort = () => controller.abort(signal?.reason);
  signal?.addEventListener("abort", onAbort);

  let res: Response;
  try {
    res = await fetch(buildUrl(path, query), {
      method,
      headers,
      body: payload,
      signal: controller.signal,
    });
  } catch (e) {
    if (signal?.aborted) throw e; // người gọi tự huỷ → để nguyên AbortError
    throw new ApiError(0, controller.signal.reason === "timeout" ? "timeout" : "network_error");
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }

  if (!res.ok) {
    const error = await parseError(res);
    if (res.status === 401 && token) tokenStore.clear(); // token hết hạn / không hợp lệ
    throw error;
  }
  if (res.status === 204) return undefined as T;
  const type = res.headers.get("content-type") ?? "";
  return (type.includes("application/json") ? await res.json() : await res.blob()) as T;
}

export const api = {
  get: <T>(path: string, opts?: Omit<RequestOptions, "method" | "body">) =>
    request<T>(path, { ...opts, method: "GET" }),
  post: <T>(path: string, body?: unknown, opts?: Omit<RequestOptions, "method" | "body">) =>
    request<T>(path, { ...opts, method: "POST", body }),
  put: <T>(path: string, body?: unknown, opts?: Omit<RequestOptions, "method" | "body">) =>
    request<T>(path, { ...opts, method: "PUT", body }),
  patch: <T>(path: string, body?: unknown, opts?: Omit<RequestOptions, "method" | "body">) =>
    request<T>(path, { ...opts, method: "PATCH", body }),
  delete: <T = void>(path: string, opts?: Omit<RequestOptions, "method" | "body">) =>
    request<T>(path, { ...opts, method: "DELETE" }),
};

/** URL tuyệt đối cho đường dẫn backend trả về (vd. `payment_url`, `cover_url`) */
export function absoluteApiUrl(path: string): string {
  return path.startsWith("http") ? path : `${API_URL}${path}`;
}
