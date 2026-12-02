/** Định dạng hiển thị theo tiếng Việt. */

const VND = new Intl.NumberFormat("vi-VN");

/** 1500000 → "1.500.000 đ" (tiền luôn là số nguyên VND – NFR-DAT-01) */
export function formatVND(amount: number): string {
  return `${VND.format(Math.round(amount))} đ`;
}

/** 1500000 → "1,5 triệu"; dùng cho số liệu tổng ngắn gọn */
export function formatVNDShort(amount: number): string {
  const units: Array<[number, string]> = [
    [1_000_000_000, "tỷ"],
    [1_000_000, "triệu"],
  ];
  for (const [value, label] of units) {
    if (Math.abs(amount) >= value) {
      const n = Math.round((amount / value) * 10) / 10;
      return `${n.toLocaleString("vi-VN")} ${label}`;
    }
  }
  return formatVND(amount);
}

function toDate(value: string | Date): Date {
  // "2027-01-10" (ngày không giờ) → hiểu là ngày địa phương, tránh lệch múi giờ
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, d] = value.split("-").map(Number);
    return new Date(y, m - 1, d);
  }
  return new Date(value);
}

/** "2027-01-10" → "10/01/2027" */
export function formatDate(value: string | Date): string {
  return toDate(value).toLocaleDateString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

/** ISO datetime → "14:05 10/01/2027" */
export function formatDateTime(value: string | Date): string {
  const d = toDate(value);
  const time = d.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
  return `${time} ${formatDate(d)}`;
}

/** Phần trăm tiến độ; giữ > 100 (QĐ3b) */
export function formatPercent(value: number): string {
  return `${value.toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%`;
}
