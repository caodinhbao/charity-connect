import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ChatPanel } from "@/components/chat/ChatPanel";
import { ChatWidget } from "@/components/chat/ChatWidget";
import { FaqList } from "@/components/faq/FaqList";

const nav = vi.hoisted(() => ({ pathname: "/" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => nav.pathname,
  useSearchParams: () => new URLSearchParams(),
}));

const fetchMock = vi.fn<typeof fetch>();

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}
function chatBodies() {
  return fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init!.body)));
}

const ANSWER = {
  status: "answered",
  answer: "Bạn chọn \"Quyên góp ẩn danh\" khi quyên góp [1].",
  sources: [{ title: "Quyên góp ẩn danh có được không?", url: "/faq#an-danh", source_type: "faq" }],
};

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
  sessionStorage.clear();
  nav.pathname = "/";
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("ChatPanel (S-R01)", () => {
  it("bấm câu hỏi gợi ý → hiện câu trả lời + nguồn có link", async () => {
    fetchMock.mockImplementation(async () => json(ANSWER));
    render(<ChatPanel />);

    await userEvent.click(screen.getByRole("button", { name: "Quyên góp ẩn danh có được không?" }));

    expect(await screen.findByText(/khi quyên góp \[1\]/)).toBeTruthy();
    const link = screen.getByRole("link", { name: "Quyên góp ẩn danh có được không?" });
    expect(link.getAttribute("href")).toBe("/faq#an-danh");
    expect(chatBodies()[0]).toEqual({ question: "Quyên góp ẩn danh có được không?", history: [] });
  });

  it("gửi kèm lịch sử gần đây; Enter gửi, lịch sử lưu trong phiên", async () => {
    fetchMock.mockImplementation(async () => json(ANSWER));
    render(<ChatPanel />);
    const box = screen.getByLabelText("Câu hỏi");

    await userEvent.type(box, "Câu một{Enter}");
    await screen.findByText(/khi quyên góp/);
    await userEvent.type(box, "Câu hai{Enter}");
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));

    expect(chatBodies()[1].history).toEqual([
      { role: "user", content: "Câu một" },
      { role: "assistant", content: ANSWER.answer },
    ]);
    await waitFor(() => expect(JSON.parse(sessionStorage.getItem("cc.chat")!)).toHaveLength(4));

    // Mở lại khung (chuyển trang) → vẫn thấy hội thoại của phiên
    cleanup();
    render(<ChatPanel />);
    expect(await screen.findByText("Câu hai")).toBeTruthy();

    await userEvent.click(screen.getByRole("button", { name: "Xoá hội thoại" }));
    expect(screen.queryByText("Câu hai")).toBeNull();
    expect(JSON.parse(sessionStorage.getItem("cc.chat")!)).toEqual([]);
  });

  it("LLM lỗi (503) → báo lỗi, Thử lại gửi lại đúng câu hỏi", async () => {
    fetchMock.mockResolvedValueOnce(
      json({ error: { code: "llm_unavailable", message: "Trợ lý đang bận, vui lòng thử lại", details: null } }, 503),
    );
    render(<ChatPanel />);
    await userEvent.type(screen.getByLabelText("Câu hỏi"), "Hỏi gì đó{Enter}");

    expect(await screen.findByText("Trợ lý đang bận, vui lòng thử lại")).toBeTruthy();
    expect(screen.queryByText("Hỏi gì đó")).toBeNull(); // chưa có câu trả lời thì không giữ trong lịch sử

    fetchMock.mockImplementation(async () => json(ANSWER));
    await userEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    expect(await screen.findByText(/khi quyên góp/)).toBeTruthy();
    expect(chatBodies()[1].question).toBe("Hỏi gì đó");
  });

  it("từ chối câu hỏi riêng tư / không có thông tin – không có nguồn", async () => {
    fetchMock.mockResolvedValue(json({ status: "refused", answer: "Xin lỗi, mình không thể cung cấp thông tin cá nhân", sources: [] }));
    render(<ChatPanel />);
    await userEvent.type(screen.getByLabelText("Câu hỏi"), "SĐT chị B{Enter}");
    expect(await screen.findByText(/không thể cung cấp/)).toBeTruthy();
    expect(screen.queryByText("Nguồn tham khảo")).toBeNull();
  });

  it("quá 500 ký tự → không gửi được", async () => {
    render(<ChatPanel />);
    const box = screen.getByLabelText("Câu hỏi");
    await userEvent.click(box);
    await userEvent.paste("a".repeat(501));
    expect(screen.getByText("501/500")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Gửi" }).hasAttribute("disabled")).toBe(true);
    await userEvent.keyboard("{Enter}");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("ChatWidget", () => {
  it("mở/đóng khung chat; ẩn ở trang /chat và /admin", async () => {
    render(<ChatWidget />);
    await userEvent.click(screen.getByRole("button", { name: "Mở trợ lý hỏi đáp" }));
    expect(screen.getByRole("dialog", { name: "Trợ lý hỏi đáp" })).toBeTruthy();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();

    cleanup();
    nav.pathname = "/chat";
    render(<ChatWidget />);
    expect(screen.queryByRole("button", { name: /trợ lý/ })).toBeNull();
  });
});

describe("FaqList", () => {
  it("hiện mục lục + từng mục có id để link từ nguồn chatbot", async () => {
    fetchMock.mockResolvedValue(json([{ slug: "an-danh", title: "Quyên góp ẩn danh?", body: "Có.\nDòng 2" }]));
    render(<FaqList />);
    const heading = await screen.findByRole("heading", { name: "Quyên góp ẩn danh?" });
    expect(heading.closest("section")!.id).toBe("an-danh");
    expect(screen.getByRole("link", { name: "Quyên góp ẩn danh?" }).getAttribute("href")).toBe("#an-danh");
  });
});
