"use client";

/**
 * Hội thoại với chatbot (E04).
 * Lịch sử CHỈ lưu tạm trong sessionStorage của tab (BR-R04, FR-CHAT-07): đóng tab là mất,
 * server không lưu. Mỗi câu hỏi gửi kèm vài lượt gần nhất để chatbot hiểu ngữ cảnh.
 */

import { useCallback, useEffect, useRef, useState } from "react";

import { isApiError } from "@/lib/api/client";
import { ragApi, type ChatSource, type ChatStatus, type HistoryTurn } from "@/lib/api/rag";

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  status?: ChatStatus;
  sources?: ChatSource[];
}

const KEY = "cc.chat";
const MAX_STORED = 40;
const HISTORY_TURNS = 6;

function load(): ChatMessage[] {
  try {
    const raw = sessionStorage.getItem(KEY);
    const data = raw ? (JSON.parse(raw) as ChatMessage[]) : [];
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

function save(messages: ChatMessage[]) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(messages.slice(-MAX_STORED)));
  } catch {
    // chế độ riêng tư / đầy bộ nhớ: bỏ qua, hội thoại vẫn chạy trong trang
  }
}

let seq = 0;
const newId = () => `${Date.now().toString(36)}-${(seq++).toString(36)}`;

export function useChat() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [pending, setPending] = useState(false);
  /** Lỗi của lần hỏi gần nhất (mạng, LLM quá tải, quá lượt) – kèm câu hỏi để thử lại */
  const [error, setError] = useState<{ message: string; question: string } | null>(null);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => setMessages(load()), []);
  useEffect(() => () => controller.current?.abort(), []);

  const ask = useCallback(
    async (raw: string) => {
      const question = raw.trim();
      if (!question || pending) return;
      setError(null);

      const history: HistoryTurn[] = messages
        .filter((m) => m.status !== "refused")
        .slice(-HISTORY_TURNS)
        .map((m) => ({ role: m.role, content: m.content }));
      const userMsg: ChatMessage = { id: newId(), role: "user", content: question };
      setMessages((list) => {
        const next = [...list, userMsg];
        save(next);
        return next;
      });

      setPending(true);
      controller.current = new AbortController();
      try {
        const res = await ragApi.chat(question, history, controller.current.signal);
        const reply: ChatMessage = {
          id: newId(),
          role: "assistant",
          content: res.answer,
          status: res.status,
          sources: res.sources,
        };
        setMessages((list) => {
          const next = [...list, reply];
          save(next);
          return next;
        });
      } catch (e) {
        if (controller.current?.signal.aborted) return;
        // Bỏ câu hỏi vừa gửi khỏi lịch sử; người dùng bấm "Thử lại" để gửi lại
        setMessages((list) => {
          const next = list.filter((m) => m.id !== userMsg.id);
          save(next);
          return next;
        });
        const message = isApiError(e) ? e.message : "Không gửi được câu hỏi. Vui lòng thử lại.";
        setError({ message, question });
      } finally {
        setPending(false);
      }
    },
    [messages, pending],
  );

  const retry = useCallback(() => {
    if (error) void ask(error.question);
  }, [ask, error]);

  const clear = useCallback(() => {
    controller.current?.abort();
    setMessages([]);
    setError(null);
    setPending(false);
    save([]);
  }, []);

  return { messages, pending, error, ask, retry, clear };
}
