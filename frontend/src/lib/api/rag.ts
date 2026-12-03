/** API chatbot (E03) – `/api/v1/rag`. */

import { api } from "@/lib/api/client";

export const MAX_QUESTION = 500;

export type ChatStatus = "answered" | "no_info" | "refused";

export interface ChatSource {
  title: string;
  /** Đường dẫn trang trong FE: /faq#…, /campaigns/<id> */
  url: string;
  source_type: "faq" | "campaign";
}

export interface ChatResponse {
  status: ChatStatus;
  answer: string;
  sources: ChatSource[];
}

export interface HistoryTurn {
  role: "user" | "assistant";
  content: string;
}

export interface FaqEntry {
  slug: string;
  title: string;
  body: string;
}

export const ragApi = {
  chat: (question: string, history: HistoryTurn[], signal?: AbortSignal) =>
    api.post<ChatResponse>("/api/v1/rag/chat", { question, history }, { signal, timeoutMs: 45_000 }),
  faq: (signal?: AbortSignal) => api.get<FaqEntry[]>("/api/v1/rag/faq", { signal, auth: false }),
};

export const SUGGESTED_QUESTIONS = [
  "Làm sao để quyên góp tiền?",
  "Quyên góp ẩn danh có được không?",
  "Quy trình quyên góp hiện vật như thế nào?",
  "Hồ sơ hoàn cảnh được xác minh ra sao?",
];
