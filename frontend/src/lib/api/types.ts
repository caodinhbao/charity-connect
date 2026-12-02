/** Kiểu dữ liệu dùng chung với backend (xem backend/README.md). */

/** Lỗi API thống nhất: {"error": {"code", "message", "details"}} */
export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details: unknown;
  };
}

/** Một lỗi validation (422) trong `details` */
export interface FieldErrorDetail {
  field: string;
  location: string;
  message: string;
  type: string;
}

/** Danh sách phân trang: ?page=&page_size= */
export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export type UserRole = "user" | "admin";

export interface User {
  id: number;
  email: string;
  full_name: string;
  phone: string | null;
  role: UserRole;
  is_active: boolean;
  created_at: string;
}

export interface TokenResponse {
  access_token: string;
  token_type: "bearer";
  expires_in: number;
  user: User;
}
