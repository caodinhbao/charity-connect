import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { api, ApiError, buildUrl, isApiError, request } from "@/lib/api/client";
import { tokenStore } from "@/lib/auth/token";

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
  localStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function lastCall() {
  const [url, init] = fetchMock.mock.calls.at(-1)!;
  return { url: String(url), init: init!, headers: init!.headers as Record<string, string> };
}

describe("buildUrl", () => {
  it("ghép API_URL và bỏ tham số rỗng", () => {
    const url = buildUrl("/api/v1/campaigns", { page: 2, q: "", status: undefined, featured: true });
    expect(url).toBe("http://localhost:8000/api/v1/campaigns?page=2&featured=true");
  });

  it("mã hoá ký tự tiếng Việt", () => {
    expect(buildUrl("/x", { q: "viện phí" })).toContain("q=vi%E1%BB%87n+ph%C3%AD");
  });
});

describe("request", () => {
  it("gửi JSON và trả dữ liệu", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ id: 1 }, 201));

    const data = await api.post<{ id: number }>("/api/v1/profiles", { full_name: "B" });

    expect(data).toEqual({ id: 1 });
    const { init, headers } = lastCall();
    expect(init.method).toBe("POST");
    expect(init.body).toBe('{"full_name":"B"}');
    expect(headers["Content-Type"]).toBe("application/json");
  });

  it("gắn Bearer token khi đã đăng nhập, bỏ khi auth=false", async () => {
    tokenStore.set("abc", 3600);
    fetchMock.mockImplementation(async () => jsonResponse({}));

    await api.get("/api/v1/auth/me");
    expect(lastCall().headers.Authorization).toBe("Bearer abc");

    await api.post("/api/v1/auth/login", {}, { auth: false });
    expect(lastCall().headers.Authorization).toBeUndefined();
  });

  it("FormData: không tự đặt Content-Type (để trình duyệt thêm boundary)", async () => {
    fetchMock.mockResolvedValue(jsonResponse({}));
    const form = new FormData();
    form.append("file", new Blob(["x"]), "a.png");

    await api.post("/api/v1/profiles/1/documents", form);

    expect(lastCall().init.body).toBe(form);
    expect(lastCall().headers["Content-Type"]).toBeUndefined();
  });

  it("204 → undefined", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    await expect(api.delete("/api/v1/profiles/1/documents/2")).resolves.toBeUndefined();
  });
});

describe("lỗi", () => {
  it("đọc định dạng lỗi thống nhất của backend", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ error: { code: "profile_not_editable", message: "Hồ sơ đã gửi", details: { status: "submitted" } } }, 409),
    );

    const err = (await request("/x").catch((e) => e)) as ApiError;

    expect(isApiError(err)).toBe(true);
    expect(err).toMatchObject({ status: 409, code: "profile_not_editable", message: "Hồ sơ đã gửi" });
    expect(err.details).toEqual({ status: "submitted" });
  });

  it("422 → fieldErrors theo tên trường (lấy lỗi đầu tiên)", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        error: {
          code: "validation_error",
          message: "Dữ liệu không hợp lệ",
          details: [
            { field: "email", location: "body", message: "Email sai", type: "value_error" },
            { field: "email", location: "body", message: "Lỗi thứ hai", type: "x" },
            { field: "needed_items.0.quantity", location: "body", message: "Phải > 0", type: "x" },
          ],
        },
      }, 422),
    );

    const err = (await request("/x").catch((e) => e)) as ApiError;

    expect(err.fieldErrors).toEqual({ email: "Email sai", "needed_items.0.quantity": "Phải > 0" });
  });

  it("lỗi không phải JSON (proxy 502) → internal_error, câu tiếng Việt", async () => {
    fetchMock.mockResolvedValue(new Response("<html>Bad gateway</html>", { status: 502 }));

    const err = (await request("/x").catch((e) => e)) as ApiError;

    expect(err.code).toBe("internal_error");
    expect(err.message).toMatch(/Hệ thống đang gặp sự cố/);
  });

  it("mất mạng → network_error", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));

    const err = (await request("/x").catch((e) => e)) as ApiError;

    expect(err).toMatchObject({ status: 0, code: "network_error" });
    expect(err.fieldErrors).toEqual({});
  });

  it("quá thời gian → timeout", async () => {
    fetchMock.mockImplementation(
      (_url, init) =>
        new Promise((_, reject) =>
          init!.signal!.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError"))),
        ),
    );

    const err = (await request("/x", { timeoutMs: 10 }).catch((e) => e)) as ApiError;

    expect(err.code).toBe("timeout");
  });

  it("401 khi có token → xoá token", async () => {
    tokenStore.set("expired", 3600);
    fetchMock.mockResolvedValue(
      jsonResponse({ error: { code: "token_expired", message: "Phiên đăng nhập đã hết hạn", details: null } }, 401),
    );

    await expect(api.get("/api/v1/auth/me")).rejects.toMatchObject({ code: "token_expired" });
    expect(tokenStore.get()).toBeNull();
  });
});
