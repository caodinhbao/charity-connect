import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LoginForm } from "@/components/auth/LoginForm";
import { RegisterForm } from "@/components/auth/RegisterForm";
import { RequireAuth } from "@/components/auth/RequireAuth";
import { ToastProvider } from "@/components/ui";
import type { User } from "@/lib/api/types";
import { AuthProvider, useAuth } from "@/lib/auth/AuthProvider";
import { tokenStore } from "@/lib/auth/token";

// ---- giả lập next/navigation ----
const nav = vi.hoisted(() => ({
  replace: vi.fn(),
  pathname: "/admin",
  search: "",
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: nav.replace, push: nav.replace }),
  usePathname: () => nav.pathname,
  useSearchParams: () => new URLSearchParams(nav.search),
}));

// ---- giả lập backend ----
const fetchMock = vi.fn<typeof fetch>();

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}
function apiError(status: number, code: string, message: string, details: unknown = null) {
  return json({ error: { code, message, details } }, status);
}
function makeUser(role: User["role"] = "user"): User {
  return {
    id: 1,
    email: "a@example.com",
    full_name: "Nguyễn Văn A",
    phone: null,
    role,
    is_active: true,
    created_at: "2026-12-01T00:00:00Z",
  };
}
function tokenResponse(user = makeUser()) {
  return json({ access_token: "tok-new", token_type: "bearer", expires_in: 3600, user });
}

function renderApp(ui: React.ReactNode) {
  return render(
    <ToastProvider>
      <AuthProvider>{ui}</AuthProvider>
    </ToastProvider>,
  );
}

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
  nav.replace.mockReset();
  nav.pathname = "/admin";
  nav.search = "";
  localStorage.clear();
  window.history.replaceState(null, "", "/admin");
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("RequireAuth (route guard)", () => {
  it("chưa đăng nhập → /login?next=<trang hiện tại>", async () => {
    nav.search = "page=2";
    renderApp(<RequireAuth><p>Nội dung admin</p></RequireAuth>);

    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/login?next=%2Fadmin%3Fpage%3D2"));
    expect(screen.queryByText("Nội dung admin")).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("user thường vào trang Admin → báo không có quyền", async () => {
    tokenStore.set("tok", 3600);
    fetchMock.mockResolvedValue(json(makeUser("user")));
    renderApp(<RequireAuth role="admin"><p>Nội dung admin</p></RequireAuth>);

    expect(await screen.findByText("Bạn không có quyền xem trang này")).toBeTruthy();
    expect(screen.queryByText("Nội dung admin")).toBeNull();
    expect(nav.replace).not.toHaveBeenCalled();
  });

  it("Admin → thấy nội dung", async () => {
    tokenStore.set("tok", 3600);
    fetchMock.mockResolvedValue(json(makeUser("admin")));
    renderApp(<RequireAuth role="admin"><p>Nội dung admin</p></RequireAuth>);

    expect(await screen.findByText("Nội dung admin")).toBeTruthy();
    expect(String(fetchMock.mock.calls[0][0])).toMatch(/\/api\/v1\/auth\/me$/);
  });

  it("token hết hạn (API 401) → về đăng nhập kèm reason=expired, token bị xoá", async () => {
    tokenStore.set("old", 3600);
    fetchMock.mockResolvedValue(apiError(401, "token_expired", "Phiên đăng nhập đã hết hạn"));
    renderApp(<RequireAuth><p>Bí mật</p></RequireAuth>);

    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/login?next=%2Fadmin&reason=expired"));
    expect(tokenStore.get()).toBeNull();
  });

  it("mất mạng khi lấy /me → báo lỗi + Thử lại, không đá ra đăng nhập", async () => {
    tokenStore.set("tok", 3600);
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    renderApp(<RequireAuth><p>Bí mật</p></RequireAuth>);

    expect(await screen.findByText("Không tải được thông tin tài khoản")).toBeTruthy();
    expect(nav.replace).not.toHaveBeenCalled();
    expect(tokenStore.get()).toBe("tok");

    fetchMock.mockResolvedValue(json(makeUser()));
    await userEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    expect(await screen.findByText("Bí mật")).toBeTruthy();
  });

  it("đăng xuất ngay trên trang cần đăng nhập → về trang chủ (không sang /login)", async () => {
    tokenStore.set("tok", 3600);
    fetchMock.mockResolvedValue(json(makeUser()));
    function LogoutButton() {
      const { logout } = useAuth();
      return <button onClick={logout}>Thoát</button>;
    }
    renderApp(
      <>
        <LogoutButton />
        <RequireAuth><p>Bí mật</p></RequireAuth>
      </>,
    );
    await screen.findByText("Bí mật");

    await userEvent.click(screen.getByText("Thoát"));

    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/"));
    expect(nav.replace).not.toHaveBeenCalledWith(expect.stringContaining("/login"));
    expect(tokenStore.get()).toBeNull();
  });

  it("tab khác đăng xuất (token bị xoá) → tab này cũng thoát", async () => {
    tokenStore.set("tok", 3600);
    fetchMock.mockResolvedValue(json(makeUser()));
    renderApp(<RequireAuth><p>Bí mật</p></RequireAuth>);
    await screen.findByText("Bí mật");

    act(() => tokenStore.clear());

    await waitFor(() => expect(screen.queryByText("Bí mật")).toBeNull());
    expect(nav.replace).toHaveBeenCalledWith("/login?next=%2Fadmin&reason=expired");
  });
});

describe("LoginForm", () => {
  beforeEach(() => {
    nav.pathname = "/login";
    window.history.replaceState(null, "", "/login");
  });

  it("bỏ trống → báo lỗi dưới ô, không gọi API", async () => {
    renderApp(<LoginForm />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Đăng nhập" })).toBeTruthy());

    await userEvent.click(screen.getByRole("button", { name: "Đăng nhập" }));

    expect(screen.getByText("Vui lòng nhập email")).toBeTruthy();
    expect(screen.getByText("Vui lòng nhập mật khẩu")).toBeTruthy();
    expect(document.activeElement?.getAttribute("name")).toBe("email");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sai mật khẩu → hiện thông báo của backend, xoá ô mật khẩu", async () => {
    fetchMock.mockResolvedValue(apiError(401, "invalid_credentials", "Email hoặc mật khẩu không đúng"));
    renderApp(<LoginForm />);

    await userEvent.type(screen.getByLabelText(/Email/), "a@example.com");
    await userEvent.type(screen.getByLabelText(/Mật khẩu/), "sai12345");
    await userEvent.click(screen.getByRole("button", { name: "Đăng nhập" }));

    expect(await screen.findByText("Email hoặc mật khẩu không đúng")).toBeTruthy();
    expect((screen.getByLabelText(/Mật khẩu/) as HTMLInputElement).value).toBe("");
    expect(tokenStore.get()).toBeNull();
  });

  it("đăng nhập thành công → lưu token, quay lại trang `next`", async () => {
    nav.search = "next=/campaigns/3";
    fetchMock.mockResolvedValue(tokenResponse());
    renderApp(<LoginForm />);

    await userEvent.type(screen.getByLabelText(/Email/), "  A@Example.com ");
    await userEvent.type(screen.getByLabelText(/Mật khẩu/), "matkhau123");
    await userEvent.click(screen.getByRole("button", { name: "Đăng nhập" }));

    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/campaigns/3"));
    expect(tokenStore.get()).toBe("tok-new");
    const [, init] = fetchMock.mock.calls[0];
    expect(JSON.parse(String(init!.body))).toEqual({ email: "A@Example.com", password: "matkhau123" });
    expect((init!.headers as Record<string, string>).Authorization).toBeUndefined();
    expect(await screen.findByText("Xin chào, Nguyễn Văn A!")).toBeTruthy();
  });

  it("`next` trỏ ra ngoài → về trang chủ", async () => {
    nav.search = "next=https://evil.com";
    fetchMock.mockResolvedValue(tokenResponse());
    renderApp(<LoginForm />);

    await userEvent.type(screen.getByLabelText(/Email/), "a@example.com");
    await userEvent.type(screen.getByLabelText(/Mật khẩu/), "matkhau123");
    await userEvent.click(screen.getByRole("button", { name: "Đăng nhập" }));

    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/"));
  });

  it("reason=expired → nhắc phiên đã hết hạn", async () => {
    nav.search = "reason=expired";
    renderApp(<LoginForm />);
    expect(await screen.findByText(/Phiên đăng nhập đã hết hạn/)).toBeTruthy();
  });
});

describe("RegisterForm", () => {
  beforeEach(() => {
    nav.pathname = "/register";
    window.history.replaceState(null, "", "/register");
  });

  async function fill(overrides: Partial<Record<"name" | "email" | "pw" | "confirm", string>> = {}) {
    await userEvent.type(screen.getByLabelText(/Họ và tên/), overrides.name ?? "Nguyễn Văn A");
    await userEvent.type(screen.getByLabelText(/^Email/), overrides.email ?? "a@example.com");
    await userEvent.type(screen.getByLabelText(/^Mật khẩu/), overrides.pw ?? "matkhau123");
    await userEvent.type(screen.getByLabelText(/Xác nhận mật khẩu/), overrides.confirm ?? "matkhau123");
  }

  it("kiểm tra phía giao diện: mật khẩu yếu, nhập lại sai, chưa đồng ý điều khoản", async () => {
    renderApp(<RegisterForm />);
    await fill({ pw: "abcdefgh", confirm: "khac" });
    await userEvent.click(screen.getByRole("button", { name: "Đăng ký" }));

    expect(screen.getByText("Mật khẩu phải có cả chữ và số")).toBeTruthy();
    expect(screen.getByText("Mật khẩu nhập lại không khớp")).toBeTruthy();
    expect(screen.getByText("Bạn cần đồng ý với điều khoản sử dụng")).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("email đã dùng → lỗi ngay dưới ô email", async () => {
    fetchMock.mockResolvedValue(apiError(409, "email_taken", "Email đã được sử dụng"));
    renderApp(<RegisterForm />);
    await fill();
    await userEvent.click(screen.getByLabelText(/điều khoản/));
    await userEvent.click(screen.getByRole("button", { name: "Đăng ký" }));

    const msg = await screen.findByText("Email đã được sử dụng");
    const email = screen.getByLabelText(/^Email/);
    expect(email.getAttribute("aria-invalid")).toBe("true");
    expect(email.getAttribute("aria-describedby")).toBe(msg.id);
  });

  it("lỗi 422 của backend → hiện dưới đúng ô", async () => {
    fetchMock.mockResolvedValue(
      apiError(422, "validation_error", "Dữ liệu không hợp lệ", [
        { field: "full_name", location: "body", message: "Họ tên không được để trống", type: "value_error" },
      ]),
    );
    renderApp(<RegisterForm />);
    await fill();
    await userEvent.click(screen.getByLabelText(/điều khoản/));
    await userEvent.click(screen.getByRole("button", { name: "Đăng ký" }));

    expect(await screen.findByText("Họ tên không được để trống")).toBeTruthy();
  });

  it("thành công → đã đăng nhập, không gửi trường confirm/agree", async () => {
    fetchMock.mockResolvedValue(tokenResponse());
    renderApp(<RegisterForm />);
    await fill();
    await userEvent.click(screen.getByLabelText(/điều khoản/));
    await userEvent.click(screen.getByRole("button", { name: "Đăng ký" }));

    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/"));
    expect(tokenStore.get()).toBe("tok-new");
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]!.body))).toEqual({
      full_name: "Nguyễn Văn A",
      email: "a@example.com",
      password: "matkhau123",
    });
  });
});
