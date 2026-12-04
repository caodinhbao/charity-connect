"""E06 – Bộ kiểm thử chatbot chạy trên dữ liệu demo (seed), chế độ cục bộ (không gọi Gemini).

Chế độ cục bộ chỉ so khớp từ ngữ nên yếu hơn Gemini với câu hỏi diễn đạt khác; yêu cầu vẫn ≥ 80%.
Riêng các câu từ chối / ngoài phạm vi / chiến dịch nháp phải đạt 100% (quyền riêng tư, FR-CHAT-04).
"""

import json

import pytest

from app.core.config import get_settings
from app.modules.rag import chat as chat_mod
from app.modules.rag import ingest as ingest_mod
from app.modules.rag import search as search_mod
from app.modules.rag.embeddings import LocalEmbedder
from app.modules.rag.evaluate import CASES_FILE, EvalCase, grade, load_cases, run_eval
from app.modules.rag.ingest import reindex
from app.modules.rag.llm import ExtractiveGenerator
from app.modules.rag.models import SourceType
from app.modules.rag.search import SearchHit
from app.modules.rag.sources import load_faq
from app.scripts import seed as seed_mod

EMB = LocalEmbedder()
MUST_PASS = ("rt-", "ngoai-pham-vi-", "cd-ban-nhap")


@pytest.fixture
def demo_index(db_session, monkeypatch, tmp_path):
    monkeypatch.setattr(get_settings(), "upload_dir", str(tmp_path))
    monkeypatch.setattr(get_settings(), "rag_min_score", None)
    monkeypatch.setattr(search_mod, "get_embedder", lambda: EMB)
    monkeypatch.setattr(ingest_mod, "get_embedder", lambda: EMB)
    monkeypatch.setattr(chat_mod, "get_generator", lambda: ExtractiveGenerator())
    seed_mod.seed(db_session)
    reindex(db_session)
    return db_session


def test_cases_file_valid():
    cases = load_cases()
    assert 10 <= len(cases) <= 30
    allowed = {"answered", "no_info", "refused"}
    faq_slugs = {e.slug for e in load_faq()}
    for c in cases:
        assert set(c.expect) <= allowed, c.id
        assert set(c.faq) <= faq_slugs, f"{c.id}: mã FAQ không tồn tại"
        if c.expect == ("answered",):
            assert c.faq or c.campaign, f"{c.id}: câu answered phải nêu nguồn mong đợi"
    # đủ 3 nhóm hành vi
    kinds = {e for c in cases for e in c.expect}
    assert kinds == allowed


@pytest.mark.db
def test_chatbot_passes_eval_on_demo_data(demo_index):
    report = run_eval(demo_index)
    failed = [f"{r.case.id}: {r.status} {r.sources} ({r.reason})" for r in report.results if not r.passed]
    assert report.score >= 0.8, "\n".join(failed)
    must = [f for f in failed if f.startswith(MUST_PASS)]
    assert not must, must


def _hit(title, url, kind=SourceType.FAQ):
    return SearchHit(kind, "1", title, url, "nội dung", 0.9)


def test_grade_rules():
    c = EvalCase("x", "q", ("answered",), faq=("an-danh",), forbidden=("Nháp",))
    assert grade(c, "answered", [_hit("Ẩn danh", "/faq#an-danh")]).passed
    assert grade(c, "answered", [_hit("Khác", "/faq#khac")]).reason.startswith("thiếu nguồn")
    assert grade(c, "no_info", []).reason == "mong đợi answered"
    bad = grade(c, "answered", [_hit("Ẩn danh", "/faq#an-danh"), _hit("Nháp", "/campaigns/9", SourceType.CAMPAIGN)])
    assert not bad.passed and "bị cấm" in bad.reason

    either = EvalCase("y", "q", ("answered", "no_info"))
    assert grade(either, "no_info", []).passed
    assert not grade(either, "refused", []).passed


def test_duplicate_ids_rejected(tmp_path):
    p = tmp_path / "c.json"
    case = {"id": "a", "question": "q", "expect": "no_info"}
    p.write_text(json.dumps({"cases": [case, case]}), encoding="utf-8")
    with pytest.raises(ValueError):
        load_cases(p)
    assert CASES_FILE.exists()
