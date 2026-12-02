import { beforeEach, describe, expect, it, vi } from "vitest";

import { pageItems } from "@/components/ui/Pagination";
import { isActive } from "@/components/layout/nav";
import { tokenStore } from "@/lib/auth/token";
import { formatDate, formatPercent, formatVND, formatVNDShort } from "@/lib/format";

describe("format", () => {
  it("tiền VND", () => {
    expect(formatVND(1_500_000)).toBe("1.500.000 đ");
    expect(formatVNDShort(1_500_000)).toBe("1,5 triệu");
    expect(formatVNDShort(2_000_000_000)).toBe("2 tỷ");
    expect(formatVNDShort(50_000)).toBe("50.000 đ");
  });

  it("ngày không lệch múi giờ", () => {
    expect(formatDate("2027-01-10")).toBe("10/01/2027");
  });

  it("phần trăm giữ > 100", () => {
    expect(formatPercent(150)).toBe("150%");
    expect(formatPercent(42.55)).toBe("42,6%");
  });
});

describe("tokenStore", () => {
  beforeEach(() => localStorage.clear());

  it("lưu, đọc, xoá và báo thay đổi", () => {
    const listener = vi.fn();
    const off = tokenStore.subscribe(listener);

    tokenStore.set("t1", 60);
    expect(tokenStore.get()).toBe("t1");
    tokenStore.clear();
    expect(tokenStore.get()).toBeNull();

    expect(listener).toHaveBeenCalledTimes(2);
    off();
  });

  it("token hết hạn → null", () => {
    vi.useFakeTimers();
    tokenStore.set("t1", 60);
    vi.advanceTimersByTime(61_000);
    expect(tokenStore.get()).toBeNull();
    vi.useRealTimers();
  });

  it("dữ liệu hỏng trong storage → null", () => {
    localStorage.setItem("cc.auth", "{not json");
    expect(tokenStore.get()).toBeNull();
  });
});

describe("pageItems", () => {
  it("ít trang: hiện hết", () => {
    expect(pageItems(2, 5)).toEqual([1, 2, 3, 4, 5]);
  });

  it("nhiều trang: rút gọn bằng …", () => {
    expect(pageItems(5, 10)).toEqual([1, "…", 4, 5, 6, "…", 10]);
    expect(pageItems(1, 10)).toEqual([1, 2, "…", 10]);
    expect(pageItems(10, 10)).toEqual([1, "…", 9, 10]);
  });
});

describe("isActive", () => {
  it("trang chủ chỉ khớp đúng /, trang khác khớp cả trang con", () => {
    expect(isActive("/campaigns/12", "/")).toBe(false);
    expect(isActive("/campaigns/12", "/campaigns")).toBe(true);
    expect(isActive("/campaignsx", "/campaigns")).toBe(false);
  });
});
