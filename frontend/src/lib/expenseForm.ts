/** Form ghi nhận khoản chi (D06) – kiểm tra phía trình duyệt trước khi gửi; backend vẫn kiểm tra lại. */

import { toInt } from "@/lib/campaignForm";
import { MAX_RECEIPT_BYTES } from "@/lib/api/finance";

export interface ExpenseFormValues {
  campaign_id: string;
  amount: string;
  spent_on: string;
  description: string;
  category: string;
  payee: string;
  receipt_public: boolean;
  file: File | null;
}

export const EMPTY_EXPENSE: ExpenseFormValues = {
  campaign_id: "", amount: "", spent_on: "", description: "", category: "", payee: "",
  receipt_public: false, file: null,
};

const RECEIPT_TYPES = ["image/jpeg", "image/png", "application/pdf"];

/**
 * `today` dạng YYYY-MM-DD (giờ VN). `balance`: số dư hiện tại của chiến dịch đã chọn (nếu biết)
 * – chặn sớm khoản chi vượt số dư (backend trả 409 `insufficient_balance`).
 */
export function validateExpense(v: ExpenseFormValues, today: string, balance?: number): Record<string, string> {
  const e: Record<string, string> = {};
  if (!v.campaign_id) e.campaign_id = "Vui lòng chọn chiến dịch";

  const amount = toInt(v.amount);
  if (!v.amount.trim()) e.amount = "Vui lòng nhập số tiền";
  else if (amount === null || amount <= 0) e.amount = "Số tiền phải là số nguyên VND lớn hơn 0";
  else if (balance !== undefined && amount > balance) {
    e.amount = `Vượt số dư của chiến dịch (${balance.toLocaleString("vi-VN")} đ)`;
  }

  if (!v.spent_on) e.spent_on = "Vui lòng chọn ngày chi";
  else if (v.spent_on > today) e.spent_on = "Ngày chi không được ở tương lai";

  if (!v.description.trim()) e.description = "Vui lòng nhập nội dung chi";
  else if (v.description.trim().length > 500) e.description = "Nội dung tối đa 500 ký tự";
  if (v.payee.trim().length > 200) e.payee = "Tối đa 200 ký tự";
  if (v.category.trim().length > 50) e.category = "Tối đa 50 ký tự";

  if (!v.file) e.file = "Cần tải lên chứng từ (hoá đơn, biên nhận…)";
  else if (v.file.type && !RECEIPT_TYPES.includes(v.file.type)) e.file = "Chỉ chấp nhận JPG, PNG, PDF";
  else if (v.file.size > MAX_RECEIPT_BYTES) e.file = "File tối đa 5 MB";
  return e;
}

/** Map mã lỗi backend → ô tương ứng */
export const EXPENSE_ERROR_FIELD: Record<string, keyof ExpenseFormValues> = {
  insufficient_balance: "amount",
  invalid_spent_on: "spent_on",
  receipt_required: "file",
  file_type_not_allowed: "file",
  file_too_large: "file",
  file_empty: "file",
};
