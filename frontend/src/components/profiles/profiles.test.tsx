import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ToastProvider } from "@/components/ui";
import type { Profile, ProfileStatus } from "@/lib/api/profiles";
import { changedFields, EMPTY_PROFILE, missingToErrors, validateDocument, validateProfile } from "@/lib/profileForm";
import { MyProfiles } from "./MyProfiles";
import { ProfileEditor } from "./ProfileEditor";
import { ProfileStatusView, stepOf } from "./ProfileStatusView";

const nav = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, replace: nav.push }),
  usePathname: () => "/profiles/new",
  useSearchParams: () => new URLSearchParams(),
}));

const fetchMock = vi.fn<typeof fetch>();

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const FULL = {
  full_name: "Phạm Thị Hoa", phone: "0901000001", address: "Phường Vĩ Dạ, Huế",
  situation: "Suy thận mạn, chạy thận 3 lần/tuần.", support_needs: "Chi phí chạy thận 6 tháng.",
};

function profile(over: Partial<Profile> = {}): Profile {
  return {
    id: 5, owner_id: 1, status: "draft", submitted_at: null, created_at: "2027-01-10T03:00:00Z",
    updated_at: "2027-01-10T03:00:00Z", review_note: null, documents: [], ...FULL, ...over,
  };
}

const PDF = () => new File(["%PDF-1.4"], "giay-xac-nhan.pdf", { type: "application/pdf" });

type Handler = (url: URL, init?: RequestInit) => Response | Promise<Response>;
function routes(handlers: Record<string, Handler>) {
  fetchMock.mockImplementation(async (input, init) => {
    const url = new URL(String(input));
    const key = `${init?.method ?? "GET"} ${url.pathname}`;
    const h = handlers[key];
    return h ? h(url, init) : json({ error: { code: "not_found", message: "Không có" } }, 404);
  });
}
function calls(method: string, path: string) {
  return fetchMock.mock.calls.filter(([u, i]) => (i?.method ?? "GET") === method && new URL(String(u)).pathname === path);
}
function withToast(ui: React.ReactNode) {
  return render(<ToastProvider>{ui}</ToastProvider>);
}
async function fill(form: HTMLElement, values: Partial<typeof FULL>) {
  const labels: Record<string, RegExp> = {
    full_name: /Họ và tên/, phone: /Số điện thoại/, address: /Địa chỉ liên hệ/,
    situation: /Mô tả hoàn cảnh/, support_needs: /Nhu cầu hỗ trợ/,
  };
  for (const [k, v] of Object.entries(values)) {
    const el = within(form).getByLabelText(labels[k]);
    await userEvent.clear(el);
    await userEvent.type(el, v!);
  }
}

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
  nav.push.mockReset();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("kiểm tra form hồ sơ", () => {
  it("lưu nháp chỉ kiểm tra định dạng; gửi thì bắt buộc đủ trường + minh chứng", () => {
    expect(validateProfile(EMPTY_PROFILE, 0, false)).toEqual({});
    const e = validateProfile(EMPTY_PROFILE, 0, true);
    expect(Object.keys(e).sort()).toEqual(["address", "documents", "full_name", "phone", "situation", "support_needs"]);
    expect(validateProfile({ ...FULL, phone: "abc" }, 1, false).phone).toMatch(/8–20 chữ số/);
    expect(validateProfile({ ...FULL, phone: "+84 901 000 001" }, 1, true)).toEqual({});
  });

  it("file minh chứng, trường đã đổi, lỗi thiếu trường từ backend", () => {
    expect(validateDocument(PDF())).toBeNull();
    expect(validateDocument(new File(["x"], "a.exe", { type: "application/x-msdownload" }))).toMatch(/JPG, PNG, PDF/);
    expect(changedFields(FULL, { ...FULL, phone: " 0909 " })).toEqual({ phone: "0909" });
    expect(missingToErrors(["phone", "documents", "la"])).toEqual({
      phone: "Vui lòng nhập số điện thoại", documents: expect.stringMatching(/ít nhất 1 minh chứng/),
    });
  });

  it("bước tiến trình theo trạng thái", () => {
    const steps = (s: ProfileStatus) => stepOf(s);
    expect(steps("draft")).toEqual({ step: 1, done: false });
    expect(steps("submitted").step).toBe(3);
    expect(steps("approved")).toEqual({ step: 4, done: true });
  });
});

describe("Tạo / sửa hồ sơ (WF03)", () => {
  // Gõ nhiều ô bằng userEvent → chậm khi chạy cả bộ test song song
  it("gửi hồ sơ mới: thiếu trường → báo lỗi; đủ → tạo nháp, tải minh chứng, gửi, sang trang trạng thái", { timeout: 15_000 }, async () => {
    let created: unknown;
    routes({
      "POST /api/v1/profiles": (_u, init) => { created = JSON.parse(String(init?.body)); return json(profile(), 201); },
      "POST /api/v1/profiles/5/documents": () => json({ id: 1, original_name: "giay-xac-nhan.pdf",
        content_type: "application/pdf", size_bytes: 8, created_at: "2027-01-10T03:00:00Z" }, 201),
      "POST /api/v1/profiles/5/submit": () => json(profile({ status: "submitted" })),
    });
    withToast(<ProfileEditor />);
    const form = screen.getByRole("form", { name: "Hồ sơ cần hỗ trợ" });

    await userEvent.click(within(form).getByRole("button", { name: "Gửi hồ sơ" }));
    expect(within(form).getByText("Vui lòng nhập họ và tên")).toBeTruthy();
    expect(within(form).getByText(/ít nhất 1 minh chứng/)).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();

    await fill(form, FULL);
    await userEvent.upload(within(form).getByLabelText("Tải lên minh chứng"), PDF());
    expect(within(form).getByText(/giay-xac-nhan\.pdf/)).toBeTruthy();
    await userEvent.click(within(form).getByRole("button", { name: "Gửi hồ sơ" }));

    await waitFor(() => expect(nav.push).toHaveBeenCalledWith("/profiles/5"));
    expect(created).toEqual(FULL);
    expect(calls("POST", "/api/v1/profiles/5/documents")).toHaveLength(1);
    expect(calls("POST", "/api/v1/profiles/5/submit")).toHaveLength(1);
    expect(window.location.pathname).toBe("/profiles/5/edit"); // lưu lần 2 không tạo trùng
    expect(await screen.findByText(/Đã gửi hồ sơ/)).toBeTruthy();
  });

  it("lưu nháp lần 2 chỉ PATCH trường đã đổi (không tạo hồ sơ mới)", { timeout: 15_000 }, async () => {
    let patched: unknown;
    routes({
      "POST /api/v1/profiles": () => json(profile({ phone: null, address: null, situation: null, support_needs: null }), 201),
      "PATCH /api/v1/profiles/5": (_u, init) => { patched = JSON.parse(String(init?.body)); return json(profile()); },
    });
    withToast(<ProfileEditor />);
    const form = screen.getByRole("form", { name: "Hồ sơ cần hỗ trợ" });
    await fill(form, { full_name: FULL.full_name });
    await userEvent.click(within(form).getByRole("button", { name: "Lưu bản nháp" }));
    expect(await screen.findByText("Đã lưu bản nháp")).toBeTruthy();

    await fill(form, { phone: FULL.phone });
    await userEvent.click(within(form).getByRole("button", { name: "Lưu bản nháp" }));
    await waitFor(() => expect(patched).toEqual({ phone: FULL.phone }));
    expect(calls("POST", "/api/v1/profiles")).toHaveLength(1);
  });

  it("bổ sung khi Admin yêu cầu: hiện lý do; lỗi thiếu trường từ backend gắn vào ô", async () => {
    routes({
      "GET /api/v1/profiles/5": () => json(profile({
        status: "need_more_info", review_note: "Bổ sung giấy xác nhận của UBND xã",
        documents: [{ id: 1, original_name: "cu.pdf", content_type: "application/pdf", size_bytes: 2048, created_at: "2027-01-10T03:00:00Z" }],
      })),
      "DELETE /api/v1/profiles/5/documents/1": () => new Response(null, { status: 204 }),
      "POST /api/v1/profiles/5/submit": () => json({ error: { code: "profile_incomplete", message: "Thiếu",
        details: { missing: ["documents"] } } }, 400),
    });
    withToast(<ProfileEditor profileId={5} />);
    expect(await screen.findByText("Bổ sung giấy xác nhận của UBND xã")).toBeTruthy();
    const form = screen.getByRole("form", { name: "Hồ sơ cần hỗ trợ" });
    expect(within(form).getByLabelText(/Họ và tên/)).toHaveProperty("value", FULL.full_name);

    // Xoá minh chứng duy nhất → gửi bị chặn ngay phía trình duyệt
    await userEvent.click(within(form).getByRole("button", { name: "Xoá cu.pdf" }));
    await waitFor(() => expect(within(form).queryByText(/cu\.pdf/)).toBeNull());
    await userEvent.click(within(form).getByRole("button", { name: "Gửi hồ sơ" }));
    expect(within(form).getByText(/ít nhất 1 minh chứng/)).toBeTruthy();
    expect(calls("POST", "/api/v1/profiles/5/submit")).toHaveLength(0);
  });

  it("hồ sơ đã gửi → không cho sửa", async () => {
    routes({ "GET /api/v1/profiles/5": () => json(profile({ status: "submitted" })) });
    withToast(<ProfileEditor profileId={5} />);
    expect(await screen.findByText("Hồ sơ này không sửa được nữa")).toBeTruthy();
    expect(screen.queryByRole("form")).toBeNull();
  });

  it("tải minh chứng lỗi → báo dưới ô minh chứng, hồ sơ không bị gửi", { timeout: 15_000 }, async () => {
    routes({
      "POST /api/v1/profiles": () => json(profile(), 201),
      "POST /api/v1/profiles/5/documents": () => json({ error: { code: "file_type_not_allowed",
        message: "Chỉ chấp nhận file JPG, PNG, PDF" } }, 400),
    });
    withToast(<ProfileEditor />);
    const form = screen.getByRole("form", { name: "Hồ sơ cần hỗ trợ" });
    await fill(form, FULL);
    await userEvent.upload(within(form).getByLabelText("Tải lên minh chứng"), PDF());
    await userEvent.click(within(form).getByRole("button", { name: "Gửi hồ sơ" }));
    expect(await within(form).findByText(/giay-xac-nhan\.pdf: Chỉ chấp nhận file JPG, PNG, PDF/)).toBeTruthy();
    expect(calls("POST", "/api/v1/profiles/5/submit")).toHaveLength(0);
    expect(nav.push).not.toHaveBeenCalled();
  });
});

describe("Trạng thái hồ sơ (WF04) + danh sách", () => {
  it("đang chờ xác minh: tiến trình ở bước 3, không có nút sửa", async () => {
    routes({ "GET /api/v1/profiles/5": () => json(profile({ status: "submitted", submitted_at: "2027-01-11T03:00:00Z" })) });
    withToast(<ProfileStatusView id={5} />);
    expect(await screen.findByText("Đang chờ xác minh")).toBeTruthy();
    const steps = within(screen.getByRole("list", { name: "Tiến trình hồ sơ" })).getAllByRole("listitem");
    expect(steps[2].getAttribute("aria-current")).toBe("step");
    expect(screen.getByText(FULL.address)).toBeTruthy();
    expect(screen.queryByRole("link", { name: /Bổ sung|Tiếp tục/ })).toBeNull();
  });

  it("bị từ chối → hiện lý do; cần bổ sung → nút Bổ sung thông tin", async () => {
    routes({ "GET /api/v1/profiles/5": () => json(profile({ status: "rejected", review_note: "Không thuộc phạm vi hỗ trợ" })) });
    withToast(<ProfileStatusView id={5} />);
    expect(await screen.findByText("Lý do: Không thuộc phạm vi hỗ trợ")).toBeTruthy();
    cleanup();

    routes({ "GET /api/v1/profiles/5": () => json(profile({ status: "need_more_info", review_note: "Thiếu giấy tờ" })) });
    withToast(<ProfileStatusView id={5} />);
    const link = await screen.findByRole("link", { name: "Bổ sung thông tin" });
    expect(link.getAttribute("href")).toBe("/profiles/5/edit");
  });

  it("hồ sơ của người khác (404) → thông báo không tìm thấy", async () => {
    routes({});
    withToast(<ProfileStatusView id={99} />);
    expect(await screen.findByText("Không tìm thấy hồ sơ")).toBeTruthy();
  });

  it("danh sách: trống → lối tạo hồ sơ; có hồ sơ → trạng thái + link sửa khi được", async () => {
    routes({ "GET /api/v1/profiles": () => json({ items: [], total: 0, page: 1, page_size: 20, total_pages: 0 }) });
    withToast(<MyProfiles />);
    expect((await screen.findByRole("link", { name: "Tạo hồ sơ cần hỗ trợ" })).getAttribute("href")).toBe("/profiles/new");
    cleanup();

    routes({ "GET /api/v1/profiles": () => json({ items: [profile({ status: "need_more_info" }), profile({ id: 6, status: "approved" })],
      total: 2, page: 1, page_size: 20, total_pages: 1 }) });
    withToast(<MyProfiles />);
    expect(await screen.findByRole("link", { name: "Hồ sơ #5 – Phạm Thị Hoa" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Bổ sung" }).getAttribute("href")).toBe("/profiles/5/edit");
    expect(screen.getByText("Đã duyệt")).toBeTruthy();
  });
});
