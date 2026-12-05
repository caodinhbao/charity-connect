"""E06 – Chấm chatbot trên bộ câu hỏi kiểm thử (app/modules/rag/data/eval_cases.json).

    python -m app.scripts.rag_eval                 # dùng cấu hình thật (Gemini nếu có LLM_API_KEY)
    python -m app.scripts.rag_eval --delay 4       # Gemini gói free: chờ giữa các câu
    python -m app.scripts.rag_eval --min-score 0.8 # mặc định; dưới mức → mã thoát 1

Cần dữ liệu demo (seed) và đã lập chỉ mục (rag_index). Trong Docker:

    docker compose exec backend python -m app.scripts.rag_eval
"""

import argparse
import sys

from app.core.config import get_settings
from app.core.db import SessionLocal
from app.core.errors import ServiceUnavailableError
from app.modules.rag.evaluate import run_eval


def main() -> int:
    parser = argparse.ArgumentParser(description="Chấm chatbot trên bộ câu hỏi kiểm thử")
    parser.add_argument("--min-score", type=float, default=0.8, help="Tỉ lệ đạt tối thiểu (mặc định 0.8)")
    parser.add_argument("--delay", type=float, default=0.0, help="Số giây chờ giữa các câu")
    args = parser.parse_args()

    mode = "Gemini" if get_settings().llm_api_key else "cục bộ (không có LLM_API_KEY)"
    print(f"Chế độ: {mode}")
    with SessionLocal() as db:
        try:
            report = run_eval(db, delay=args.delay)
        except ServiceUnavailableError as exc:
            print(f"Lỗi gọi dịch vụ AI: {exc.message}", file=sys.stderr)
            return 2

    for r in report.results:
        mark = "ĐẠT " if r.passed else "LỖI "
        src = ", ".join(r.sources) or "-"
        line = f"{mark} {r.case.id:<26} {r.status:<9} nguồn: {src}"
        print(line + (f"  ← {r.reason}" if r.reason else ""))

    total = len(report.results)
    print(f"\nKết quả: {report.passed}/{total} câu đạt ({report.score:.0%}), yêu cầu ≥ {args.min_score:.0%}")
    return 0 if report.score >= args.min_score else 1


if __name__ == "__main__":
    sys.exit(main())
