"""Nguồn dữ liệu công khai cho chatbot (E01, BR-R01).

- FAQ / quy trình: `data/faq.md`, mỗi mục "## " là một nguồn.
- Chiến dịch đã công khai (published/closed) – lấy qua `campaigns.service`, chỉ trường công khai.

KHÔNG thêm nguồn từ hồ sơ hoàn cảnh, giao dịch, người dùng (NFR-SEC-05).
"""

import re
import unicodedata
from dataclasses import dataclass
from pathlib import Path

from sqlalchemy.orm import Session

from app.modules.campaigns import service as campaigns
from app.modules.rag.models import SourceType

FAQ_FILE = Path(__file__).parent / "data" / "faq.md"


@dataclass(frozen=True)
class Source:
    source_type: SourceType
    source_id: str
    title: str
    url: str
    text: str


def slugify(title: str) -> str:
    s = unicodedata.normalize("NFD", title.lower()).replace("đ", "d")
    s = "".join(c for c in s if unicodedata.category(c) != "Mn")
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")[:80] or "muc"


@dataclass(frozen=True)
class FaqEntry:
    slug: str
    title: str
    body: str


def parse_faq(markdown: str) -> list[FaqEntry]:
    markdown = re.sub(r"<!--.*?-->", "", markdown, flags=re.S)
    entries: list[FaqEntry] = []
    for block in re.split(r"^## +", markdown, flags=re.M)[1:]:
        title, _, body = block.partition("\n")
        body = body.strip()
        m = re.match(r"\{#([a-z0-9-]+)\}\s*", body)
        slug = m.group(1) if m else slugify(title)
        if m:
            body = body[m.end():].strip()
        if title.strip() and body:
            entries.append(FaqEntry(slug=slug, title=title.strip(), body=body))
    return entries


def load_faq(path: Path = FAQ_FILE) -> list[FaqEntry]:
    return parse_faq(path.read_text(encoding="utf-8")) if path.is_file() else []


def faq_sources() -> list[Source]:
    return [
        Source(SourceType.FAQ, e.slug, e.title, f"/faq#{e.slug}", f"{e.title}\n\n{e.body}")
        for e in load_faq()
    ]


def campaign_sources(db: Session) -> list[Source]:
    return [
        Source(SourceType.CAMPAIGN, str(d["id"]), d["title"], f"/campaigns/{d['id']}", d["text"])
        for d in campaigns.public_index_documents(db)
    ]


def all_sources(db: Session) -> list[Source]:
    return faq_sources() + campaign_sources(db)
