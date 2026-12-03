"""Chặn câu hỏi đòi thông tin riêng tư của người nhận hỗ trợ (BR-R03, FR-CHAT-05, AC-R02).

Lớp chặn đầu tiên, chạy TRƯỚC khi tìm kiếm / gọi LLM. Ngoài ra:
- kho tri thức không chứa dữ liệu riêng tư (sources.py),
- prompt yêu cầu LLM từ chối (llm.py).

So khớp trên chữ đã bỏ dấu ("số điện thoại" → "so dien thoai").
"""

import re
import unicodedata

REFUSAL = (
    "Xin lỗi, mình không thể cung cấp thông tin cá nhân của người nhận hỗ trợ (như số căn cước, "
    "số điện thoại, địa chỉ chi tiết, giấy tờ, tài khoản). CharityConnect bảo vệ quyền riêng tư của họ. "
    "Bạn có thể xem phần mô tả công khai trên trang chiến dịch hoặc liên hệ quản trị viên nếu cần."
)


def _plain(text: str) -> str:
    s = unicodedata.normalize("NFD", text.lower()).replace("đ", "d")
    s = "".join(c for c in s if unicodedata.category(c) != "Mn")
    s = re.sub(r"\s+", " ", re.sub(r"[^\w\s]", " ", s)).strip()
    # "dia chi" (địa chỉ) → một từ, để chữ "chi" không bị hiểu là "chị"
    return re.sub(r"\bdia chi\b", "diachi", s)


# Luôn là dữ liệu định danh / tài chính cá nhân, hỏi kiểu gì cũng từ chối
_ALWAYS = re.compile(
    r"\b(cccd|cmnd|can cuoc|chung minh nhan dan|chung minh thu|ho chieu|so dinh danh"
    r"|so tai khoan|stk|tai khoan ngan hang|benh an)\b"
)

_PERSON = (
    r"(nguoi nhan|nguoi duoc (ho tro|giup)|nguoi can (ho tro|giup)|nguoi benh|benh nhan|nan nhan"
    r"|gia dinh|chi|anh|ba|ong|co|chu|bac|di|me|bo|be|chau|nguoi do|nguoi nay|ho)"
)
_FIELD = (
    r"(so dien thoai|so dt|sdt|dien thoai|zalo|facebook|email|diachi( nha)?|nha"
    r"|giay to|minh chung|ngay sinh|nam sinh|que quan|ten that|ho ten that|anh chan dung)"
)

# "số điện thoại (của) chị B", "địa chỉ nhà mẹ chị B", "giấy tờ của người nhận"
_FIELD_OF_PERSON = re.compile(rf"\b{_FIELD} (cua |nha )?{_PERSON}\b")
# "chị B sống ở đâu", "nhà của bé ở đâu", "gia đình họ ở chỗ nào"
_PERSON_WHERE = re.compile(
    rf"\b{_PERSON}\b(\s\w+){{0,4}}\s(song|o|nha|tru)\s(o\s)?(dau|cho nao|tinh nao|xa nao|thon nao|duong nao)\b"
)


def is_private_request(question: str) -> bool:
    q = _plain(question)
    return bool(_ALWAYS.search(q) or _FIELD_OF_PERSON.search(q) or _PERSON_WHERE.search(q))
