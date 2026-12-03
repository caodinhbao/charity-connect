"use client";

/**
 * S-R01 – Khung chatbot: câu hỏi gợi ý, đang trả lời, báo lỗi + thử lại, nguồn tham khảo có link.
 * Dùng cho cả trang /chat và nút chat nổi (ChatWidget).
 */

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";

import { Button, Spinner } from "@/components/ui";
import { MAX_QUESTION, SUGGESTED_QUESTIONS } from "@/lib/api/rag";
import { type ChatMessage, useChat } from "@/lib/chat/useChat";
import { cn } from "@/lib/cn";

export function ChatPanel({ className, compact = false }: { className?: string; compact?: boolean }) {
  const { messages, pending, error, ask, retry, clear } = useChat();
  const [input, setInput] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const tooLong = input.length > MAX_QUESTION;

  // Cuộn xuống tin mới nhất
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, pending, error]);

  function send(text: string) {
    if (!text.trim() || tooLong || pending) return;
    void ask(text);
    setInput("");
    inputRef.current?.focus();
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    send(input);
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    // Enter gửi, Shift+Enter xuống dòng
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send(input);
    }
  }

  return (
    <div className={cn("flex min-h-0 flex-col", className)}>
      <div ref={listRef} className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4" aria-live="polite">
        {messages.length === 0 && !pending && (
          <div className="space-y-3">
            <p className="text-sm text-muted">
              Xin chào! Mình trả lời dựa trên thông tin công khai của CharityConnect (câu hỏi thường gặp, các chiến dịch).
              Bạn có thể hỏi:
            </p>
            <ul className="flex flex-wrap gap-2">
              {SUGGESTED_QUESTIONS.map((q) => (
                <li key={q}>
                  <button type="button" onClick={() => send(q)}
                          className="rounded-full border border-brand-200 bg-brand-50 px-3 py-1.5 text-left text-sm text-brand-800 hover:bg-brand-100">
                    {q}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {messages.map((m) => <Message key={m.id} message={m} compact={compact} />)}

        {pending && (
          <div role="status" className="flex items-center gap-2 text-sm text-muted">
            <Spinner size="sm" /> Đang trả lời…
          </div>
        )}
        {error && (
          <div role="alert" className="space-y-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900">
            <p>{error.message}</p>
            <button type="button" onClick={retry} className="font-medium underline underline-offset-2">
              Thử lại
            </button>
          </div>
        )}
      </div>

      <form onSubmit={onSubmit} className="space-y-1 border-t border-line p-3">
        <div className="flex items-end gap-2">
          <textarea
            ref={inputRef}
            rows={compact ? 1 : 2}
            aria-label="Câu hỏi"
            placeholder="Nhập câu hỏi…"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onKeyDown}
            aria-invalid={tooLong || undefined}
            className={cn(
              "block max-h-32 min-h-10 flex-1 resize-none rounded-lg border bg-surface px-3 py-2 text-sm",
              "focus:outline-none focus:ring-2 focus:ring-brand-500/40",
              tooLong ? "border-red-500" : "border-line focus:border-brand-500",
            )}
          />
          <Button type="submit" disabled={!input.trim() || tooLong} loading={pending}>Gửi</Button>
        </div>
        <div className="flex items-center justify-between text-xs text-muted">
          <span className={cn(tooLong && "text-red-600")}>
            {input.length}/{MAX_QUESTION}
          </span>
          {messages.length > 0 && (
            <button type="button" onClick={clear} className="hover:text-ink hover:underline">
              Xoá hội thoại
            </button>
          )}
        </div>
        <p className="text-[11px] leading-snug text-muted">
          Hội thoại chỉ lưu tạm trên trình duyệt này. Không nhập thông tin cá nhân nhạy cảm.
        </p>
      </form>
    </div>
  );
}

function Message({ message: m, compact }: { message: ChatMessage; compact: boolean }) {
  if (m.role === "user") {
    return (
      <div className="flex justify-end">
        <p className="max-w-[85%] whitespace-pre-line break-words rounded-2xl rounded-br-sm bg-brand-600 px-3 py-2 text-sm text-white">
          {m.content}
        </p>
      </div>
    );
  }
  return (
    <div className="flex justify-start">
      <div
        className={cn(
          "max-w-[90%] space-y-2 rounded-2xl rounded-bl-sm px-3 py-2 text-sm",
          m.status === "refused" ? "border border-amber-200 bg-amber-50 text-amber-900" : "bg-canvas text-ink",
        )}
      >
        <p className="whitespace-pre-line break-words">{m.content}</p>
        {m.sources && m.sources.length > 0 && (
          <div className="border-t border-line pt-2">
            <p className="text-xs font-medium text-muted">Nguồn tham khảo</p>
            <ol className="mt-1 space-y-0.5 text-xs">
              {m.sources.map((s, i) => (
                <li key={`${s.url}-${i}`}>
                  <span className="text-muted">[{i + 1}] </span>
                  <Link href={s.url} className="text-brand-700 underline-offset-2 hover:underline">
                    {s.title}
                  </Link>
                  {!compact && (
                    <span className="text-muted"> · {s.source_type === "faq" ? "Câu hỏi thường gặp" : "Chiến dịch"}</span>
                  )}
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>
    </div>
  );
}
