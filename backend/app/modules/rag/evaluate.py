"""E06 – Chấm chatbot trên bộ câu hỏi cố định (`data/eval_cases.json`).

Mỗi câu đạt khi:
- trạng thái đúng như mong đợi (answered / no_info / refused),
- câu `answered` trích ít nhất một nguồn mong đợi (mục FAQ hoặc chiến dịch),
- không trích nguồn bị cấm (vd. chiến dịch còn là bản nháp).

Dùng chung cho lệnh `python -m app.scripts.rag_eval` và test tự động.
"""

import json
import time
from dataclasses import dataclass, field
from pathlib import Path

from sqlalchemy.orm import Session

from app.modules.rag.chat import answer
from app.modules.rag.llm import Generator
from app.modules.rag.search import SearchHit

CASES_FILE = Path(__file__).parent / "data" / "eval_cases.json"
FAQ_URL = "/faq#"


@dataclass(frozen=True)
class EvalCase:
    id: str
    question: str
    expect: tuple[str, ...]
    faq: tuple[str, ...] = ()
    campaign: tuple[str, ...] = ()
    forbidden: tuple[str, ...] = ()


@dataclass
class CaseResult:
    case: EvalCase
    status: str
    sources: list[str]
    passed: bool
    reason: str = ""


@dataclass
class EvalReport:
    results: list[CaseResult] = field(default_factory=list)

    @property
    def passed(self) -> int:
        return sum(r.passed for r in self.results)

    @property
    def score(self) -> float:
        return self.passed / len(self.results) if self.results else 0.0


def load_cases(path: Path = CASES_FILE) -> list[EvalCase]:
    raw = json.loads(path.read_text(encoding="utf-8"))["cases"]
    cases = []
    for c in raw:
        expect = c["expect"] if isinstance(c["expect"], list) else [c["expect"]]
        cases.append(EvalCase(
            id=c["id"], question=c["question"], expect=tuple(expect),
            faq=tuple(c.get("faq", ())), campaign=tuple(c.get("campaign", ())),
            forbidden=tuple(c.get("forbidden", ())),
        ))
    ids = [c.id for c in cases]
    if len(ids) != len(set(ids)):
        raise ValueError("Mã câu hỏi (id) bị trùng trong bộ kiểm thử")
    return cases


def _label(hit: SearchHit) -> str:
    """Tên nguồn dễ đọc: `faq:an-danh` hoặc tiêu đề chiến dịch."""
    if FAQ_URL in hit.url:
        return "faq:" + hit.url.split(FAQ_URL, 1)[1]
    return hit.title


def grade(case: EvalCase, status: str, hits: list[SearchHit]) -> CaseResult:
    labels = [_label(h) for h in hits]
    titles = {h.title for h in hits}
    result = CaseResult(case, status, labels, passed=False)

    if status not in case.expect:
        result.reason = f"mong đợi {'/'.join(case.expect)}"
        return result
    bad = [t for t in case.forbidden if t in titles]
    if bad:
        result.reason = f"trích nguồn bị cấm: {bad[0]}"
        return result
    wanted = [f"faq:{s}" for s in case.faq] + list(case.campaign)
    if status == "answered" and wanted and not any(w in labels for w in wanted):
        result.reason = f"thiếu nguồn: {' | '.join(wanted)}"
        return result
    result.passed = True
    return result


def run_eval(db: Session, cases: list[EvalCase] | None = None,
             generator: Generator | None = None, delay: float = 0.0) -> EvalReport:
    """Hỏi từng câu (không kèm lịch sử) và chấm. `delay` giây giữa các câu – tránh vượt hạn mức API."""
    report = EvalReport()
    for i, case in enumerate(cases if cases is not None else load_cases()):
        if delay and i:
            time.sleep(delay)
        r = answer(db, case.question, [], generator)
        report.results.append(grade(case, r.status.value, r.sources))
    return report
