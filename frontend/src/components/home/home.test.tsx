import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import HomePage from "@/app/page";
import type { Campaign } from "@/lib/api/campaigns";

const fetchMock = vi.fn<typeof fetch>();

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function campaign(id: number, title: string): Campaign {
  return {
    id, title, description: "", category: null, region: null, goal_amount: 10_000_000,
    raised_amount: 5_000_000, progress_percent: 50, start_date: "2027-01-01", end_date: "2027-02-01",
    days_left: 10, status: "published", is_accepting_donations: true, is_featured: id === 1,
    cover_url: null, needed_items: [], published_at: null, closed_at: null, closed_reason: null,
  };
}

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Trang chủ (S-C01)", () => {
  it("hiện số liệu tổng và chiến dịch nổi bật", async () => {
    fetchMock.mockImplementation(async (input) => {
      const path = new URL(String(input)).pathname;
      if (path.endsWith("/stats")) {
        return json({ total_raised: 1_250_000_000, campaigns: 12, active_campaigns: 5, items_received: 340 });
      }
      return json([campaign(1, "Bếp ăn bệnh viện"), campaign(2, "Học bổng cho em")]);
    });
    render(<HomePage />);

    expect(await screen.findByText("1,3 tỷ")).toBeTruthy();
    expect(screen.getByText("1,3 tỷ").getAttribute("title")).toBe("1.250.000.000 đ");
    expect(screen.getByText("12")).toBeTruthy();
    expect(screen.getByText("340")).toBeTruthy();
    expect(await screen.findByRole("link", { name: "Bếp ăn bệnh viện" })).toBeTruthy();
    expect(screen.getByText("Nổi bật")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Xem tất cả →" }).getAttribute("href")).toBe("/campaigns");
  });

  it("chưa có chiến dịch → trạng thái rỗng; lỗi số liệu không làm hỏng trang", async () => {
    fetchMock.mockImplementation(async (input) => {
      const path = new URL(String(input)).pathname;
      if (path.endsWith("/stats")) return new Response("oops", { status: 500 });
      return json([]);
    });
    render(<HomePage />);

    expect(await screen.findByText("Chưa có chiến dịch đang gây quỹ")).toBeTruthy();
    expect(screen.queryByLabelText("Số liệu tổng")).toBeNull();
    expect(screen.getByRole("heading", { name: /Kết nối yêu thương/ })).toBeTruthy();
  });

  it("lỗi tải chiến dịch nổi bật → nút Thử lại", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    render(<HomePage />);
    expect(await screen.findByText("Không tải được chiến dịch")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Thử lại" })).toBeTruthy();
  });
});
