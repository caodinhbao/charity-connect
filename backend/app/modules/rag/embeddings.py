"""Biến văn bản thành vector (E01/E02).

- `GeminiEmbedder`: model `EMBEDDING_MODEL` của Google (cần LLM_API_KEY), vector 768 chiều.
- `LocalEmbedder`: không cần mạng/khoá – băm từ và cặp từ vào 768 chiều ("bag of words").
  Chỉ khớp theo từ ngữ, không hiểu nghĩa; dùng cho dev/test/CI khi chưa có key.

Hai loại cho vector KHÁC NHAU → mỗi chunk lưu tên model, tìm kiếm chỉ so với chunk cùng model.
Đổi loại → chạy lại `python -m app.scripts.rag_index`.
"""

import hashlib
import math
import re
import unicodedata
from functools import lru_cache
from typing import Protocol

from app.core.config import get_settings
from app.modules.rag.models import EMBEDDING_DIM


class EmbeddingError(Exception):
    """Dịch vụ embedding lỗi (mạng, hết hạn mức…)."""


class Embedder(Protocol):
    name: str
    #: Ngưỡng cosine mặc định: dưới ngưỡng coi như không liên quan
    default_min_score: float

    def embed_documents(self, texts: list[str]) -> list[list[float]]: ...

    def embed_query(self, text: str) -> list[float]: ...


# --- Cục bộ ----------------------------------------------------------------------

_WORD = re.compile(r"\w+", re.UNICODE)
# Từ quá phổ biến trong tiếng Việt – bỏ để điểm tương đồng có ý nghĩa hơn
_STOP = set(
    "là và của có cho các những được không thì mà này đó với một như để khi ở tại từ trong "
    "bao nhiêu gì nào sao thế làm tôi bạn mình em anh chị ai đâu đã đang sẽ rồi nữa ra vào "
    "lên xuống hay hoặc nếu vì nên cũng chỉ vẫn còn rất quá làm sao thế nào như muốn hỏi cho "
    "xin vui lòng ơi ạ nhé".split()
)


def _strip_accents(s: str) -> str:
    s = unicodedata.normalize("NFD", s)
    return "".join(c for c in s if unicodedata.category(c) != "Mn").replace("đ", "d")


# Từ của lĩnh vực, có mặt ở gần như mọi nguồn ("chiến dịch hỗ trợ…", "quyên góp…") → giảm
# trọng số (giống IDF thấp), để từ khoá phân biệt như "chạy thận", "mái nhà" quyết định kết quả.
_COMMON = {"chien", "dich", "ho", "tro", "quyen", "gop"}
_COMMON_WEIGHT = 0.3


def _tokens(text: str) -> list[tuple[str, float]]:
    words = [w for w in _WORD.findall(text.lower()) if w not in _STOP and not w.isdigit()]
    # Thêm bản không dấu: người dùng gõ "vien phi" vẫn khớp "viện phí"
    plain = [_strip_accents(w) for w in words]
    out = [(w, _COMMON_WEIGHT if p in _COMMON else 1.0) for w, p in zip(words, plain)]
    # Từ không dấu (ASCII như "charityconnect") trùng với bản gốc → không đếm 2 lần
    out += [(p, _COMMON_WEIGHT if p in _COMMON else 1.0) for w, p in zip(words, plain) if p != w]
    # Cụm 2 từ ("hien_vat", "an_danh") mang nghĩa rõ hơn từ đơn → trọng số cao hơn
    for a, b in zip(plain, plain[1:]):
        out.append((f"{a}_{b}", _COMMON_WEIGHT if a in _COMMON and b in _COMMON else 2.0))
    return out


def _bucket(token: str) -> tuple[int, float]:
    h = hashlib.blake2b(token.encode(), digest_size=8).digest()
    n = int.from_bytes(h, "big")
    return n % EMBEDDING_DIM, (1.0 if (n >> 63) & 1 else -1.0)


class LocalEmbedder:
    name = "local-hash-v3"
    # Đo trên bộ E06 (eval_cases.json): câu ngoài phạm vi ≤ 0.07, câu có nguồn ≥ 0.12
    default_min_score = 0.1

    def _embed(self, text: str) -> list[float]:
        counts: dict[str, float] = {}
        weights: dict[str, float] = {}
        for tok, w in _tokens(text):
            counts[tok] = counts.get(tok, 0) + 1
            weights[tok] = w
        vec = [0.0] * EMBEDDING_DIM
        for tok, tf in counts.items():
            i, sign = _bucket(tok)
            # 1 + log(tf): từ lặp nhiều lần không lấn át (đoạn ngắn lặp "quyên góp" 3 lần)
            vec[i] += sign * weights[tok] * (1 + math.log(tf))
        norm = math.sqrt(sum(v * v for v in vec))
        if norm == 0:
            vec[0] = 1.0  # tránh vector 0 (cosine không xác định)
            return vec
        return [v / norm for v in vec]

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        return [self._embed(t) for t in texts]

    def embed_query(self, text: str) -> list[float]:
        return self._embed(text)


# --- Gemini ----------------------------------------------------------------------


class GeminiEmbedder:
    default_min_score = 0.6
    BATCH = 50

    def __init__(self, api_key: str, model: str, timeout_s: int):
        from google import genai
        from google.genai import types

        self._types = types
        self._client = genai.Client(
            api_key=api_key, http_options=types.HttpOptions(timeout=timeout_s * 1000)
        )
        self._model = model
        self.name = f"gemini:{model}:{EMBEDDING_DIM}"

    def _call(self, texts: list[str], task: str) -> list[list[float]]:
        from google.genai import errors

        out: list[list[float]] = []
        for i in range(0, len(texts), self.BATCH):
            try:
                res = self._client.models.embed_content(
                    model=self._model,
                    contents=texts[i : i + self.BATCH],
                    config=self._types.EmbedContentConfig(
                        task_type=task, output_dimensionality=EMBEDDING_DIM
                    ),
                )
            except (errors.APIError, OSError, TimeoutError) as exc:
                raise EmbeddingError(str(exc)) from exc
            out.extend(_normalize(e.values) for e in res.embeddings)
        return out

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        return self._call(texts, "RETRIEVAL_DOCUMENT")

    def embed_query(self, text: str) -> list[float]:
        return self._call([text], "RETRIEVAL_QUERY")[0]


def _normalize(values) -> list[float]:
    # Gemini chỉ chuẩn hoá sẵn ở 3072 chiều; rút gọn 768 chiều cần tự chuẩn hoá
    norm = math.sqrt(sum(v * v for v in values)) or 1.0
    return [v / norm for v in values]


@lru_cache
def get_embedder() -> Embedder:
    s = get_settings()
    if s.llm_api_key:
        return GeminiEmbedder(s.llm_api_key, s.embedding_model, s.llm_timeout_seconds)
    return LocalEmbedder()


def min_score(embedder: Embedder) -> float:
    configured = get_settings().rag_min_score
    return configured if configured is not None else embedder.default_min_score
