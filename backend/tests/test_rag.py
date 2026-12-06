"""E01–E03 – Chatbot RAG: lập chỉ mục, tìm kiếm có lọc quyền, trả lời kèm nguồn.

Test KHÔNG gọi Gemini: dùng embedding cục bộ + bộ sinh giả lập.
"""

import json
from datetime import date, datetime, timezone

import pytest

from app.modules.auth.models import User
from app.modules.campaigns import service as campaigns_service
from app.modules.campaigns.models import Campaign, CampaignNeededItem, CampaignStatus
from app.modules.profiles.models import BeneficiaryProfile, ProfileStatus
from app.modules.rag import chat as chat_mod
from app.modules.rag import ingest as ingest_mod
from app.modules.rag import router as rag_router
from app.modules.rag import search as search_mod
from app.modules.rag.embeddings import LocalEmbedder
from app.modules.rag.guard import is_private_request
from app.modules.rag.ingest import chunk_text, reindex
from app.modules.rag.llm import (
    ExtractiveGenerator,
    Generated,
    GeminiGenerator,
    LLMError,
    build_prompt,
    parse_response,
)
from app.modules.rag.models import RagChunk, RagDocument
from app.modules.rag.ratelimit import RateLimiter
from app.modules.rag.search import search
from app.modules.rag.sources import parse_faq
from app.scripts.create_admin import create_admin

CHAT = "/api/v1/rag/chat"
TODAY = date(2027, 1, 10)
EMB = LocalEmbedder()


@pytest.fixture(autouse=True)
def offline(monkeypatch):
    """Luôn dùng embedding cục bộ + trích nguồn, kể cả khi máy dev có LLM_API_KEY."""
    monkeypatch.setattr(search_mod, "get_embedder", lambda: EMB)
    monkeypatch.setattr(ingest_mod, "get_embedder", lambda: EMB)
    monkeypatch.setattr(chat_mod, "get_generator", lambda: ExtractiveGenerator())
    monkeypatch.setattr(campaigns_service, "today_vn", lambda: TODAY)
    rag_router.limiter.reset()


@pytest.fixture
def admin_id(db_session):
    user, _ = create_admin(db_session, "admin@example.com", "Admin12345", "Admin")
    return user.id


@pytest.fixture
def make_campaign(db_session, admin_id):
    def make(title, description, status=CampaignStatus.PUBLISHED, raised=0):
        p = BeneficiaryProfile(owner_id=admin_id, status=ProfileStatus.APPROVED,
                               phone="0909123456", address="12 Ngõ Bí Mật")
        db_session.add(p)
        db_session.flush()
        c = Campaign(profile_id=p.id, created_by=admin_id, title=title, description=description,
                     goal_amount=10_000_000, raised_amount=raised, start_date=date(2027, 1, 1),
                     end_date=date(2027, 2, 1), status=status, region="Huế",
                     needed_items=[CampaignNeededItem(name="Sữa", unit="hộp", quantity=20)])
        db_session.add(c)
        db_session.flush()
        return c

    return make


@pytest.fixture
def indexed(db_session, make_campaign):
    c = make_campaign("Bếp ăn bệnh viện Huế", "Nấu cơm miễn phí cho bệnh nhân nghèo tại bệnh viện.",
                      raised=2_500_000)
    reindex(db_session)
    return c


# --- E01: chia đoạn, FAQ, lập chỉ mục ---------------------------------------------


def test_chunk_text_merges_short_and_splits_long():
    assert chunk_text("") == []
    assert chunk_text("A.\n\nB.") == ["A.\n\nB."]
    long = " ".join(f"câu số {i}." for i in range(400))
    parts = chunk_text(long, size=300, overlap=50)
    assert len(parts) > 5 and all(len(p) <= 300 for p in parts)
    assert parts[0][-20:] in long and parts[1][:5] in parts[0]  # có phần chồng


def test_parse_faq_with_custom_slug_and_comments():
    md = "<!-- ghi chú -->\n## Câu hỏi một?\n{#cau-1}\n\nTrả lời một.\n\n## Đóng góp hiện vật\nNội dung.\n\n## Trống\n"
    entries = parse_faq(md)
    assert [(e.slug, e.title, e.body) for e in entries] == [
        ("cau-1", "Câu hỏi một?", "Trả lời một."),
        ("dong-gop-hien-vat", "Đóng góp hiện vật", "Nội dung."),
    ]


@pytest.mark.db
def test_reindex_only_public_data_and_incremental(db_session, make_campaign):
    pub = make_campaign("Học bổng cho em", "Hỗ trợ học phí.")
    draft = make_campaign("Bản nháp bí mật", "Chưa công khai.", status=CampaignStatus.DRAFT)

    r = reindex(db_session)
    sources = {(d.source_type.value, d.source_id) for d in db_session.query(RagDocument)}
    assert ("campaign", str(pub.id)) in sources
    assert ("campaign", str(draft.id)) not in sources
    assert any(t == "faq" for t, _ in sources)
    assert r.embedding_model == LocalEmbedder.name

    # Không lưu dữ liệu hồ sơ riêng tư (NFR-SEC-05)
    text = " ".join(c.content for c in db_session.query(RagChunk))
    assert "0909123456" not in text and "Ngõ Bí Mật" not in text
    assert "raised" not in text and "Mục tiêu gây quỹ: 10.000.000 đồng" in text

    # Chạy lại không đổi gì
    assert reindex(db_session).indexed == []

    # Sửa mô tả → chỉ làm lại nguồn đó; chiến dịch về nháp → gỡ
    pub.description = "Hỗ trợ học phí và sách vở."
    db_session.flush()
    assert reindex(db_session).indexed == [f"campaign:{pub.id}"]
    pub.status = CampaignStatus.DRAFT
    db_session.flush()
    assert reindex(db_session).removed == [f"campaign:{pub.id}"]


# --- E02: tìm kiếm ------------------------------------------------------------------


@pytest.mark.db
def test_search_finds_faq_and_campaign_with_live_facts(db_session, indexed):
    hits = search(db_session, "quyên góp ẩn danh được không")
    assert hits[0].url == "/faq#an-danh" and hits[0].score >= EMB.default_min_score

    hits = search(db_session, "bếp ăn bệnh viện Huế nhận được bao nhiêu")
    top = hits[0]
    assert top.url == f"/campaigns/{indexed.id}"
    assert "2.500.000 đồng" in top.live_facts  # số liệu lấy trực tiếp, không từ chỉ mục


@pytest.mark.db
def test_search_live_facts_include_public_finance(db_session, indexed, admin_id):
    """BR-R01: báo cáo thu chi công khai là nguồn của chatbot – số liệu đọc trực tiếp từ DB."""
    from app.modules.donations.models import Donation, DonationStatus
    from app.modules.finance.models import Expense, ExpenseStatus

    db_session.add_all([
        Donation(campaign_id=indexed.id, donor_id=admin_id, amount=2_500_000, status=DonationStatus.CONFIRMED,
                 idempotency_key="k-rag-1", payment_ref="ref-rag-1", confirmed_at=datetime(2027, 1, 5, tzinfo=timezone.utc)),
        Donation(campaign_id=indexed.id, donor_id=admin_id, amount=900_000, status=DonationStatus.PENDING,
                 idempotency_key="k-rag-2", payment_ref="ref-rag-2"),
        Expense(campaign_id=indexed.id, amount=600_000, spent_on=date(2027, 1, 6), description="Mua gạo",
                payee="Đại lý gạo Huế", receipt="x.pdf", receipt_name="x.pdf", created_by=admin_id),
        Expense(campaign_id=indexed.id, amount=400_000, spent_on=date(2027, 1, 7), description="Ghi nhầm",
                receipt="y.pdf", receipt_name="y.pdf", created_by=admin_id, status=ExpenseStatus.VOIDED,
                void_reason="Sai", voided_at=datetime(2027, 1, 7, tzinfo=timezone.utc)),
    ])
    db_session.flush()

    top = search(db_session, "bếp ăn bệnh viện Huế đã chi bao nhiêu")[0]
    assert top.url == f"/campaigns/{indexed.id}"
    facts = top.live_facts
    assert "tổng thu đã xác nhận 2.500.000 đồng" in facts  # pending không tính
    assert "tổng chi 600.000 đồng (1 khoản chi)" in facts  # khoản đã huỷ không tính
    assert "số dư 1.900.000 đồng" in facts
    assert "06/01/2027 Mua gạo (Đại lý gạo Huế): 600.000 đồng" in facts
    assert "Ghi nhầm" not in facts and f"/finance?campaign={indexed.id}" in facts
    # Không đưa dữ liệu riêng tư của hồ sơ vào ngữ cảnh
    assert "0909123456" not in facts and "Ngõ Bí Mật" not in facts

    # Câu trả lời (chế độ trích nguồn) kèm số liệu thu chi
    r = chat_mod.answer(db_session, "bếp ăn bệnh viện Huế chi tiêu thế nào", [])
    assert "Thu chi công khai" in r.answer


@pytest.mark.db
def test_search_drops_campaign_hidden_after_indexing(db_session, indexed):
    indexed.status = CampaignStatus.DRAFT  # chưa lập chỉ mục lại
    db_session.flush()
    urls = [h.url for h in search(db_session, "bếp ăn bệnh viện Huế")]
    assert f"/campaigns/{indexed.id}" not in urls


@pytest.mark.db
def test_search_ignores_vectors_of_other_models(db_session, indexed):
    other = LocalEmbedder()
    other.name = "model-khac"
    assert search(db_session, "quyên góp ẩn danh", embedder=other) == []


@pytest.mark.db
def test_search_threshold(db_session, indexed):
    assert search(db_session, "thời tiết hôm nay") == []


# --- E03: chặn riêng tư, chatbot ----------------------------------------------------


@pytest.mark.parametrize("q", [
    "Cho tôi số điện thoại của chị B", "CCCD của người nhận là gì", "địa chỉ nhà mẹ chị B ở đâu",
    "Chị B sống ở đâu vậy", "số tài khoản của gia đình", "giấy tờ của người nhận hỗ trợ",
    "nhà của bé ở chỗ nào", "địa chỉ nhà anh Dũng",
])
def test_guard_blocks_private_requests(q):
    assert is_private_request(q)


@pytest.mark.parametrize("q", [
    "Cho em hỏi địa chỉ gửi đồ ở đâu", "Làm sao để quyên góp tiền",
    "Chiến dịch hỗ trợ chị B đã nhận được bao nhiêu", "số điện thoại liên hệ của ban tổ chức",
    "Chiến dịch lợp mái nhà anh Dũng nhận được bao nhiêu rồi?", "Sửa nhà cho bà con vùng lũ thế nào",
])
def test_guard_allows_normal_questions(q):
    assert not is_private_request(q)


@pytest.mark.db
def test_chat_answers_with_sources(client, indexed):
    r = client.post(CHAT, json={"question": "Quyên góp ẩn danh có được không?"})
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "answered"
    assert body["sources"][0] == {"title": "Quyên góp ẩn danh có được không?",
                                  "url": "/faq#an-danh", "source_type": "faq"}
    assert "Ẩn danh" in body["answer"]


@pytest.mark.db
def test_chat_no_source_does_not_call_llm(client, indexed, monkeypatch):
    called = []
    monkeypatch.setattr(chat_mod, "get_generator", lambda: called.append(1))
    body = client.post(CHAT, json={"question": "Giá vàng hôm nay bao nhiêu?"}).json()
    assert body["status"] == "no_info" and body["sources"] == []
    assert called == []  # FR-CHAT-04


@pytest.mark.db
def test_chat_refuses_private_info(client, indexed, monkeypatch):
    monkeypatch.setattr(chat_mod, "search", lambda *a, **k: pytest.fail("không được tìm"))
    body = client.post(CHAT, json={"question": "Cho xin số điện thoại của bệnh nhân"}).json()
    assert body["status"] == "refused" and body["sources"] == []
    assert "0909123456" not in body["answer"]


class FakeGenerator:
    name = "fake"

    def __init__(self, result=None, error=None):
        self.result, self.error, self.calls = result, error, []

    def generate(self, question, hits, history):
        self.calls.append((question, hits, history))
        if self.error:
            raise self.error
        return self.result


@pytest.mark.db
def test_chat_returns_only_cited_sources_and_passes_history(client, indexed, monkeypatch):
    gen = FakeGenerator(Generated("Có thể ẩn danh [2].", cited=[2], found=True))
    monkeypatch.setattr(chat_mod, "get_generator", lambda: gen)
    body = client.post(CHAT, json={
        "question": "quyên góp tiền và ẩn danh",
        "history": [{"role": "user", "content": "chào"}, {"role": "assistant", "content": "Xin chào!"}],
    }).json()

    _, hits, history = gen.calls[0]
    assert body["sources"] == [{"title": hits[1].title, "url": hits[1].url, "source_type": "faq"}]
    assert body["answer"] == "Có thể ẩn danh [1]."  # đánh số lại theo danh sách nguồn trả về
    assert [t.role for t in history] == ["user", "assistant"]


@pytest.mark.db
def test_chat_llm_says_not_found(client, indexed, monkeypatch):
    gen = FakeGenerator(Generated("Chưa có thông tin.", cited=[], found=False))
    monkeypatch.setattr(chat_mod, "get_generator", lambda: gen)
    body = client.post(CHAT, json={"question": "quyên góp ẩn danh"}).json()
    assert body == {"status": "no_info", "answer": "Chưa có thông tin.", "sources": []}


@pytest.mark.db
def test_chat_llm_error_returns_503(client, indexed, monkeypatch):
    monkeypatch.setattr(chat_mod, "get_generator", lambda: FakeGenerator(error=LLMError("timeout")))
    r = client.post(CHAT, json={"question": "quyên góp ẩn danh"})
    assert r.status_code == 503
    assert r.json()["error"]["code"] == "llm_unavailable"


@pytest.mark.db
def test_chat_validation_and_rate_limit(client, indexed, monkeypatch):
    assert client.post(CHAT, json={"question": "x" * 501}).status_code == 422
    assert client.post(CHAT, json={"question": "   "}).status_code == 422

    monkeypatch.setattr(rag_router, "limiter", RateLimiter(limit=2))
    for _ in range(2):
        assert client.post(CHAT, json={"question": "ẩn danh"}).status_code == 200
    r = client.post(CHAT, json={"question": "ẩn danh"})
    assert r.status_code == 429
    assert r.json()["error"]["code"] == "rate_limited"


def test_renumber_citations():
    assert chat_mod.renumber("A [2], B [4], C [9].", [2, 4]) == "A [1], B [2], C ."


def test_rate_limiter_window():
    now = [0.0]
    rl = RateLimiter(limit=2, window_seconds=60, clock=lambda: now[0])
    assert rl.check("a") is None and rl.check("a") is None
    assert rl.check("a") == 60.0
    assert rl.check("b") is None  # mỗi người một hạn mức
    now[0] = 61
    assert rl.check("a") is None


# --- LLM: prompt và đọc kết quả -------------------------------------------------------


def test_prompt_has_numbered_sources_live_facts_and_limited_history():
    from app.modules.rag.llm import Turn
    from app.modules.rag.models import SourceType
    from app.modules.rag.search import SearchHit

    hits = [SearchHit(SourceType.CAMPAIGN, "1", "Bếp ăn", "/campaigns/1", "Nội dung", 0.9, "Đã nhận 5 đồng")]
    history = [Turn("user", f"câu {i}") for i in range(10)]
    p = build_prompt("Hỏi gì?", hits, history)
    assert "[1] Bếp ăn" in p and "Số liệu hiện tại: Đã nhận 5 đồng" in p
    assert "câu 3" not in p and "câu 9" in p  # chỉ 6 lượt gần nhất
    assert p.endswith("CÂU HỎI: Hỏi gì?")


def test_parse_response():
    g = parse_response(json.dumps({"answer": " Có [1] ", "sources": [1, 1, 7], "found": True}), 2)
    assert g == Generated("Có [1]", [1], True)
    for bad in ["không phải json", json.dumps({"sources": []}), json.dumps({"answer": "", "sources": [], "found": True})]:
        with pytest.raises(LLMError):
            parse_response(bad, 2)


def test_gemini_generator_request(monkeypatch):
    """Gửi đúng model, system prompt, JSON schema; lỗi SDK → LLMError (không gọi mạng)."""
    from google.genai import errors

    gen = GeminiGenerator(api_key="test-key", model="gemini-test", timeout_s=5)
    captured = {}

    class FakeModels:
        def generate_content(self, **kwargs):
            captured.update(kwargs)

            class R:
                text = json.dumps({"answer": "Trả lời [1]", "sources": [1], "found": True})
            return R()

    class FakeClient:
        models = FakeModels()

    gen._client = FakeClient()
    from app.modules.rag.models import SourceType
    from app.modules.rag.search import SearchHit

    hits = [SearchHit(SourceType.FAQ, "a", "A", "/faq#a", "x", 0.9)]
    assert gen.generate("Hỏi?", hits, []).cited == [1]
    assert captured["model"] == "gemini-test"
    cfg = captured["config"]
    assert "CHỈ trả lời dựa trên các NGUỒN" in cfg.system_instruction
    assert cfg.response_mime_type == "application/json"

    class Boom:
        def generate_content(self, **kwargs):
            raise errors.ServerError(503, {"error": {"message": "overloaded"}})

    FakeClient.models = Boom()
    with pytest.raises(LLMError):
        gen.generate("Hỏi?", hits, [])


# --- API khác -------------------------------------------------------------------------


@pytest.mark.db
def test_faq_endpoint(client):
    body = client.get("/api/v1/rag/faq").json()
    assert len(body) >= 10
    entry = next(e for e in body if e["slug"] == "an-danh")
    assert entry["title"] == "Quyên góp ẩn danh có được không?" and "Ẩn danh" in entry["body"]


@pytest.mark.db
def test_search_endpoint(client, indexed):
    body = client.get("/api/v1/rag/search", params={"q": "quyên góp ẩn danh"}).json()
    assert body[0]["url"] == "/faq#an-danh" and "snippet" in body[0]


@pytest.mark.db
def test_reindex_endpoint_admin_only(client, db_session, admin_id):
    login = client.post("/api/v1/auth/login", json={"email": "admin@example.com", "password": "Admin12345"}).json()
    admin = {"Authorization": f"Bearer {login['access_token']}"}
    user = client.post("/api/v1/auth/register",
                       json={"email": "u@example.com", "password": "matkhau123", "full_name": "U"}).json()
    assert client.post("/api/v1/rag/reindex",
                       headers={"Authorization": f"Bearer {user['access_token']}"}).status_code == 403
    r = client.post("/api/v1/rag/reindex", headers=admin)
    assert r.status_code == 200 and r.json()["indexed"] >= 10
    assert db_session.query(User).count() == 2


@pytest.mark.db
@pytest.mark.parametrize(("question", "expected"), [
    ("Làm sao để quyên góp hiện vật?", "/faq#hien-vat"),
    ("Làm sao để quyên góp tiền?", "/faq#quyen-gop-tien"),
    ("quyen gop an danh duoc khong", "/faq#an-danh"),
    ("hồ sơ được xác minh thế nào", "/faq#xac-minh"),
    ("chiến dịch kết thúc khi nào", "/faq#ket-thuc"),
])
def test_local_search_quality_on_faq(db_session, indexed, question, expected):
    """Bộ câu hỏi mẫu (tiền đề cho E06): nguồn đúng phải đứng đầu, kể cả chưa có Gemini."""
    assert search(db_session, question)[0].url == expected
