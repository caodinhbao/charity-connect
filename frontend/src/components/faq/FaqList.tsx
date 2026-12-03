"use client";

/** Câu hỏi thường gặp – cũng là nguồn trích dẫn của chatbot (link /faq#<mã>). */

import { useEffect } from "react";

import { ButtonLink, EmptyState, ErrorAlert, LoadingBlock } from "@/components/ui";
import { ragApi } from "@/lib/api/rag";
import { useFetch } from "@/lib/useFetch";

export function FaqList() {
  const { data, error, reload } = useFetch("faq", (s) => ragApi.faq(s));

  // Dữ liệu tải sau khi trang hiện → tự cuộn tới mục trong #hash (link từ nguồn chatbot)
  useEffect(() => {
    if (!data || !window.location.hash) return;
    document.getElementById(decodeURIComponent(window.location.hash.slice(1)))?.scrollIntoView();
  }, [data]);

  if (error) return <ErrorAlert error={error} title="Không tải được câu hỏi thường gặp" onRetry={reload} />;
  if (!data) return <LoadingBlock />;
  if (data.length === 0) return <EmptyState title="Chưa có câu hỏi thường gặp" />;

  return (
    <div className="space-y-6">
      <nav aria-label="Mục lục" className="rounded-xl border border-line bg-surface p-4">
        <ul className="grid gap-1 text-sm sm:grid-cols-2">
          {data.map((e) => (
            <li key={e.slug}>
              <a href={`#${e.slug}`} className="text-brand-700 hover:underline">{e.title}</a>
            </li>
          ))}
        </ul>
      </nav>
      {data.map((e) => (
        <section key={e.slug} id={e.slug} aria-labelledby={`${e.slug}-title`}
                 className="scroll-mt-24 rounded-xl border border-line bg-surface p-5 target:border-brand-400 target:ring-2 target:ring-brand-500/30">
          <h2 id={`${e.slug}-title`} className="mb-2 font-semibold text-ink">{e.title}</h2>
          <p className="whitespace-pre-line text-sm leading-relaxed text-ink">{e.body}</p>
        </section>
      ))}
      <div className="rounded-xl bg-brand-50 p-5 text-sm">
        <p className="mb-3 text-brand-800">Chưa thấy câu trả lời? Hỏi trợ lý:</p>
        <ButtonLink href="/chat" size="sm">Mở trợ lý hỏi đáp</ButtonLink>
      </div>
    </div>
  );
}
