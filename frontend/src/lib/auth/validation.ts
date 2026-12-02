/**
 * Kiểm tra nhanh phía giao diện trước khi gửi – khớp quy tắc backend (auth/schemas.py).
 * Backend vẫn kiểm tra lại; lỗi 422 của backend hiện dưới đúng ô qua `ApiError.fieldErrors`.
 */

export type FieldErrors = Record<string, string>;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** bcrypt chỉ dùng 72 byte đầu (BCRYPT_MAX_BYTES ở backend) */
export const PASSWORD_MAX_BYTES = 72;

export function validateEmail(email: string): string | undefined {
  const v = email.trim();
  if (!v) return "Vui lòng nhập email";
  if (!EMAIL_RE.test(v)) return "Email không hợp lệ";
  return undefined;
}

export function validatePassword(password: string): string | undefined {
  if (!password) return "Vui lòng nhập mật khẩu";
  if (password.length < 8) return "Mật khẩu tối thiểu 8 ký tự";
  if (new TextEncoder().encode(password).length > PASSWORD_MAX_BYTES) {
    return `Mật khẩu tối đa ${PASSWORD_MAX_BYTES} byte`;
  }
  if (!/\p{L}/u.test(password) || !/\d/.test(password)) return "Mật khẩu phải có cả chữ và số";
  return undefined;
}

export interface LoginInput {
  email: string;
  password: string;
}

export function validateLogin({ email, password }: LoginInput): FieldErrors {
  const errors: FieldErrors = {};
  const e = validateEmail(email);
  if (e) errors.email = e;
  if (!password) errors.password = "Vui lòng nhập mật khẩu";
  return errors;
}

export interface RegisterInput {
  full_name: string;
  email: string;
  password: string;
  confirm: string;
  agree: boolean;
}

export function validateRegister(input: RegisterInput): FieldErrors {
  const errors: FieldErrors = {};
  const name = input.full_name.trim();
  if (!name) errors.full_name = "Vui lòng nhập họ tên";
  else if (name.length > 150) errors.full_name = "Họ tên tối đa 150 ký tự";
  const e = validateEmail(input.email);
  if (e) errors.email = e;
  const p = validatePassword(input.password);
  if (p) errors.password = p;
  if (!input.confirm) errors.confirm = "Vui lòng nhập lại mật khẩu";
  else if (input.confirm !== input.password) errors.confirm = "Mật khẩu nhập lại không khớp";
  if (!input.agree) errors.agree = "Bạn cần đồng ý với điều khoản sử dụng";
  return errors;
}
