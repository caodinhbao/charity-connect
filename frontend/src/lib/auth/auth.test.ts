import { describe, expect, it } from "vitest";

import { loginUrl, safeNext } from "@/lib/auth/redirect";
import { validateLogin, validatePassword, validateRegister } from "@/lib/auth/validation";

describe("safeNext – chống open redirect", () => {
  it.each([
    ["/campaigns/3", "/campaigns/3"],
    ["/profiles?tab=docs#top", "/profiles?tab=docs#top"],
    ["/tìm-kiếm", "/t%C3%ACm-ki%E1%BA%BFm"],
  ])("nhận đường dẫn nội bộ %s", (input, expected) => {
    expect(safeNext(input)).toBe(expected);
  });

  it.each([
    null,
    "",
    "https://evil.com",
    "//evil.com",
    "/\\evil.com",
    "\\\\evil.com",
    "javascript:alert(1)",
    "/\t/evil.com",
    " /x",
    "/login",
    "/register?next=/x",
  ])("từ chối %s → trang chủ", (input) => {
    expect(safeNext(input)).toBe("/");
  });

  it("loginUrl giữ trang hiện tại và lý do", () => {
    expect(loginUrl("/admin?page=2", "expired")).toBe("/login?next=%2Fadmin%3Fpage%3D2&reason=expired");
    expect(loginUrl("/")).toBe("/login");
    expect(loginUrl("/login")).toBe("/login");
    expect(loginUrl("//evil.com")).toBe("/login");
  });
});

describe("kiểm tra form", () => {
  it("mật khẩu: khớp quy tắc backend", () => {
    expect(validatePassword("")).toBe("Vui lòng nhập mật khẩu");
    expect(validatePassword("abc123")).toMatch(/tối thiểu 8/);
    expect(validatePassword("abcdefgh")).toMatch(/chữ và số/);
    expect(validatePassword("12345678")).toMatch(/chữ và số/);
    expect(validatePassword("mậtkhẩu12")).toBeUndefined();
    expect(validatePassword("ệ".repeat(24) + "1")).toMatch(/72 byte/); // 24×3 byte + 1
  });

  it("đăng nhập: email + mật khẩu bắt buộc", () => {
    expect(validateLogin({ email: "", password: "" })).toEqual({
      email: "Vui lòng nhập email",
      password: "Vui lòng nhập mật khẩu",
    });
    expect(validateLogin({ email: "a@b", password: "x" })).toEqual({ email: "Email không hợp lệ" });
    expect(validateLogin({ email: " a@b.vn ", password: "x" })).toEqual({});
  });

  it("đăng ký: mật khẩu nhập lại và điều khoản", () => {
    const ok = { full_name: "Nguyễn Văn A", email: "a@b.vn", password: "matkhau123", confirm: "matkhau123", agree: true };
    expect(validateRegister(ok)).toEqual({});
    expect(validateRegister({ ...ok, full_name: "   ", confirm: "khac123456", agree: false })).toEqual({
      full_name: "Vui lòng nhập họ tên",
      confirm: "Mật khẩu nhập lại không khớp",
      agree: "Bạn cần đồng ý với điều khoản sử dụng",
    });
  });
});
