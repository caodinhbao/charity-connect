"""Dữ liệu demo (B02) – đi qua ĐÚNG các hàm nghiệp vụ (không chèn thẳng DB), nên số "đã nhận",
trạng thái, audit log luôn khớp quy tắc như khi người dùng thao tác thật.

    python -m app.scripts.seed

Trong Docker:

    docker compose exec backend python -m app.scripts.seed

Chạy lại: đã có dữ liệu demo (tài khoản admin.demo@example.com) thì bỏ qua, không tạo trùng.
Mọi tài khoản demo dùng mật khẩu `Demo12345`. Tên, số điện thoại, địa chỉ đều là dữ liệu giả.

Sau khi seed có:
- 1 Admin, 3 nhà hảo tâm, 9 người cần hỗ trợ.
- Hồ sơ ở đủ trạng thái: nháp, chờ xác minh (có minh chứng), cần bổ sung, bị từ chối, đã duyệt.
- Hồ sơ đã duyệt chưa có chiến dịch đang mở (Tùng; Minh – chiến dịch đã đóng) → demo tạo chiến dịch (C07).
- Chiến dịch: đang gây quỹ (nổi bật, gần đạt, vượt mục tiêu, mới mở), bản nháp, đã kết thúc.
- Giao dịch: thành công, ẩn danh, đang xử lý, thất bại.
- Hiện vật: đã cam kết, đã tiếp nhận (nhận thiếu), đã bàn giao (có minh chứng), đã huỷ.
"""

import io
import struct
import sys
import zlib
from datetime import date, timedelta
from pathlib import Path

from fastapi import UploadFile
from sqlalchemy import select
from sqlalchemy.orm import Session
from starlette.datastructures import Headers

from app.core.clock import today_vn
from app.core.db import SessionLocal
from app.modules.auth import service as auth_service
from app.modules.auth.models import User
from app.modules.auth.schemas import RegisterIn
from app.modules.campaigns import service as campaigns
from app.modules.campaigns.models import Campaign, CampaignStatus
from app.modules.campaigns.schemas import CampaignCreate, CampaignUpdate
from app.modules.donations import in_kind_service as in_kind
from app.modules.donations import service as donations
from app.modules.donations.in_kind_schemas import PledgeCreate, ReceiveIn
from app.modules.donations.models import DeliveryMethod
from app.modules.donations.schemas import CallbackResult, DonationCreate
from app.modules.finance import service as finance
from app.modules.profiles import service as profiles
from app.modules.profiles.schemas import ProfileIn
from app.modules.verification import service as verification
from app.modules.verification.models import Decision
from app.modules.verification.schemas import DecisionIn
from app.scripts.create_admin import create_admin

PASSWORD = "Demo12345"
ADMIN_EMAIL = "admin.demo@example.com"

DONORS = [
    ("an.nguyen@example.com", "Nguyễn Văn An"),
    ("binh.tran@example.com", "Trần Thị Bình"),
    ("cuong.le@example.com", "Lê Minh Cường"),
]


# --- Tiện ích -------------------------------------------------------------------------


def _png(r: int, g: int, b: int, w: int = 64, h: int = 36) -> bytes:
    """Ảnh PNG một màu (làm minh chứng giả) – không cần thư viện ảnh."""
    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data))

    raw = b"".join(b"\x00" + bytes((r, g, b)) * w for _ in range(h))
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b""))


def _pdf(title: str) -> bytes:
    """PDF 1 trang mở được bằng trình xem thường (hoá đơn giả). Font chuẩn không có dấu tiếng Việt
    → bỏ dấu."""
    import unicodedata

    plain = unicodedata.normalize("NFD", title).replace("đ", "d").replace("Đ", "D")
    plain = "".join(c for c in plain if unicodedata.category(c) != "Mn" and ord(c) < 128)
    plain = plain.replace("\\", "").replace("(", "").replace(")", "")
    stream = f"BT /F1 16 Tf 50 780 Td (HOA DON - DU LIEU DEMO) Tj 0 -30 Td /F1 12 Tf ({plain}) Tj ET".encode()
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R "
        b"/Resources << /Font << /F1 5 0 R >> >> >>",
        b"<< /Length " + str(len(stream)).encode() + b" >>\nstream\n" + stream + b"\nendstream",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    out, offsets = bytearray(b"%PDF-1.4\n"), []
    for i, body in enumerate(objects, 1):
        offsets.append(len(out))
        out += f"{i} 0 obj\n".encode() + body + b"\nendobj\n"
    xref = len(out)
    out += f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n".encode()
    out += b"".join(f"{o:010d} 00000 n \n".encode() for o in offsets)
    out += f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode()
    return bytes(out)


def _upload(name: str, data: bytes) -> UploadFile:
    return UploadFile(file=io.BytesIO(data), filename=name,
                      headers=Headers({"content-type": "image/png"}))


def _user(db: Session, email: str, name: str, phone: str | None = None) -> User:
    return auth_service.register_user(
        db, RegisterIn(email=email, password=PASSWORD, full_name=name, phone=phone)
    )


_key = 0


def _donate(db, donor: User, campaign_id: int, amount: int, *, result=CallbackResult.SUCCESS,
            message=None, anonymous=False):
    """Tạo giao dịch rồi gửi callback đã ký như cổng thanh toán sandbox (result=None → để pending)."""
    global _key
    _key += 1
    d, _ = donations.create_donation(db, donor, DonationCreate(
        campaign_id=campaign_id, amount=amount, message=message, is_anonymous=anonymous,
        idempotency_key=f"seed-{campaign_id}-{_key:04d}",
    ), None)
    if result is not None:
        body, sig = donations.build_callback(d, result)
        donations.handle_callback(db, body, sig)
    return d


# --- Seed -------------------------------------------------------------------------------


# Ảnh bìa minh hoạ (tự vẽ – seed_assets/make_covers.py). Thay ảnh: giữ tên file, ≤ 5 MB.
COVER_DIR = Path(__file__).parent / "seed_assets" / "covers"
SEED_COVERS = {
    "Viện phí chạy thận cho chị Hoa": "chay-than.png",
    "Lợp lại mái nhà cho gia đình anh Dũng sau bão": "mai-nha.png",
    "Tiếp sức đến trường cho ba con chị Lan": "den-truong.png",
    "Phẫu thuật tim cho bé Minh": "phau-thuat-tim.png",
    "Xe lăn và vật lý trị liệu cho cô Thu": "xe-lan.png",
}


def _set_seed_cover(db: Session, admin: User, c: Campaign) -> bool:
    """Gắn ảnh bìa mẫu cho chiến dịch (qua đúng hàm nghiệp vụ). Không có file → bỏ qua."""
    name = SEED_COVERS.get(c.title)
    path = COVER_DIR / name if name else None
    if path is None or not path.is_file():
        return False
    campaigns.set_cover(db, c.id, admin, _upload(name, path.read_bytes()), None)
    return True


def attach_missing_covers(db: Session) -> int:
    """DB đã seed từ trước (vd. bản demo trên Render) → gắn ảnh bìa cho chiến dịch mẫu còn thiếu.
    Chiến dịch đã đóng không sửa được (quy tắc C05) → bỏ qua. Trả số ảnh đã gắn."""
    admin = auth_service.get_user_by_email(db, ADMIN_EMAIL)
    if admin is None:
        return 0
    rows = db.scalars(select(Campaign).where(
        Campaign.title.in_(SEED_COVERS), Campaign.cover_image.is_(None),
        Campaign.status != CampaignStatus.CLOSED,
    )).all()
    return sum(_set_seed_cover(db, admin, c) for c in rows)


def seed(db: Session) -> bool:
    """Trả False nếu đã có dữ liệu demo."""
    if auth_service.get_user_by_email(db, ADMIN_EMAIL):
        return False

    today = today_vn()
    admin, _ = create_admin(db, ADMIN_EMAIL, PASSWORD, "Quản trị viên Demo")
    donors = [_user(db, e, n) for e, n in DONORS]
    an, binh, cuong = donors

    def profile(email, name, phone, address, situation, needs, *, submit=True, doc=False):
        # Gửi hồ sơ bắt buộc có minh chứng (C01) → hồ sơ gửi đi luôn kèm doc=True
        u = _user(db, email, name, phone)
        p = profiles.create_profile(db, u, ProfileIn(
            full_name=name, phone=phone, address=address, situation=situation, support_needs=needs,
        ), None)
        if doc:
            profiles.add_document(db, p.id, u, _upload("giay-xac-nhan.png", _png(200, 220, 240)), None)
        if submit:
            profiles.submit_profile(db, p.id, u, None)
        return u, p

    def decide(p, decision: Decision, note=None):
        verification.decide(db, p.id, admin, DecisionIn(decision=decision, note=note), None)

    # --- Hồ sơ --------------------------------------------------------------------------
    _, hoa = profile(
        "hoa.pham@example.com", "Phạm Thị Hoa", "0901000001", "Xã Phú Mậu, Phú Vang, Huế",
        "Chị Hoa 42 tuổi, suy thận mạn phải chạy thận 3 lần/tuần. Chồng mất sớm, một mình nuôi hai con nhỏ "
        "bằng nghề bán rau, không đủ chi phí điều trị.",
        "Hỗ trợ chi phí chạy thận và thuốc trong 6 tháng; sữa dinh dưỡng cho người bệnh.", doc=True)
    _, dung = profile(
        "dung.vo@example.com", "Võ Văn Dũng", "0901000002", "Thôn 3, Kỳ Anh, Hà Tĩnh",
        "Cơn bão số 4 làm sập mái nhà gia đình anh Dũng (5 người, có mẹ già 80 tuổi). Gia đình đang ở tạm nhà hàng xóm.",
        "Hỗ trợ tôn, gỗ và công thợ để lợp lại mái nhà trước mùa mưa.", doc=True)
    _, lan = profile(
        "lan.dang@example.com", "Đặng Thị Lan", "0901000003", "Bản Lướt, Sa Pa, Lào Cai",
        "Chị Lan làm nương, nuôi ba con đang tuổi đi học. Năm nay mất mùa nên các con có nguy cơ bỏ học.",
        "Học phí, sách vở, quần áo ấm cho ba cháu năm học mới.", doc=True)
    _, minh = profile(
        "minh.bui@example.com", "Bùi Quang Minh", "0901000004", "Phường 7, Quận 8, TP. HCM",
        "Em Minh 9 tuổi cần phẫu thuật tim bẩm sinh. Bố mẹ làm công nhân, thu nhập thấp.",
        "Chi phí phẫu thuật và hồi sức sau mổ.", doc=True)
    _, thu = profile(
        "thu.ho@example.com", "Hồ Thị Thu", "0901000005", "Xã Đức Phổ, Quảng Ngãi",
        "Cô Thu 60 tuổi sống một mình, bị liệt nửa người sau tai biến.",
        "Xe lăn, tã người lớn và chi phí vật lý trị liệu.", doc=True)
    _, tung = profile(
        "tung.phan@example.com", "Phan Thanh Tùng", "0901000006", "Huyện Trà Cú, Trà Vinh",
        "Anh Tùng bị tai nạn lao động mất khả năng làm việc, vợ đang mang thai, hai con nhỏ.",
        "Hỗ trợ sinh hoạt phí 3 tháng và chi phí sinh nở.", doc=True)
    _, nam = profile(
        "nam.do@example.com", "Đỗ Văn Nam", "0901000007", "Xã Quảng Thành, Hải Hà, Quảng Ninh",
        "Gia đình anh Nam có con bị bệnh bạch cầu, đang điều trị tại Viện Huyết học.",
        "Chi phí điều trị đợt 2 và tiền ăn ở cho người nhà.", doc=True)                      # chờ xác minh
    _, yen = profile(
        "yen.ngo@example.com", "Ngô Thị Yến", "0901000008", "Huyện Krông Pắc, Đắk Lắk",
        "Chị Yến cần hỗ trợ sau khi nhà bị cháy.", "Đồ dùng sinh hoạt cơ bản.", doc=True)              # sẽ cần bổ sung
    _, khoa = profile(
        "khoa.trinh@example.com", "Trịnh Văn Khoa", "0901000009", "Hà Nội",
        "Cần vốn mở rộng cửa hàng.", "Vay 200 triệu đồng.", doc=True)                                   # sẽ bị từ chối
    profile("mai.anh@example.com", "Mai Anh", None, None, None, None, submit=False)            # nháp

    for p in (hoa, dung, lan, minh, thu, tung):
        decide(p, Decision.APPROVE, "Đã xác minh giấy tờ và gọi điện xác nhận với địa phương.")
    decide(yen, Decision.REQUEST_INFO, "Vui lòng bổ sung giấy xác nhận của UBND xã về vụ cháy.")
    decide(khoa, Decision.REJECT, "Nhu cầu vay vốn kinh doanh không thuộc phạm vi hỗ trợ của nền tảng.")

    # --- Chiến dịch -----------------------------------------------------------------------
    def campaign(p, title, description, goal, start: date, end: date, items, *, category, region,
                 publish=True, featured=False):
        c = campaigns.create_campaign(db, admin, CampaignCreate(
            profile_id=p.id, title=title, description=description, goal_amount=goal,
            category=category, region=region, start_date=start, end_date=end, needed_items=items,
        ), None)
        if featured:
            campaigns.update_campaign(db, c.id, admin, CampaignUpdate(is_featured=True), None)
        _set_seed_cover(db, admin, c)  # gắn trước khi đóng chiến dịch (đã đóng thì không sửa được)
        if publish:
            campaigns.publish_campaign(db, c.id, admin, None)
        return c

    c_hoa = campaign(
        hoa, "Viện phí chạy thận cho chị Hoa",
        "Chị Hoa (Huế) bị suy thận mạn, phải chạy thận 3 lần mỗi tuần. Một mình chị nuôi hai con nhỏ bằng "
        "nghề bán rau nên không đủ chi phí điều trị.\n\nSố tiền quyên góp dùng cho chi phí chạy thận, thuốc "
        "trong 6 tháng. Hiện vật (sữa dinh dưỡng) được trao trực tiếp cho gia đình.",
        60_000_000, today - timedelta(days=20), today + timedelta(days=40),
        [{"name": "Sữa dinh dưỡng", "unit": "hộp", "quantity": 60},
         {"name": "Tã người lớn", "unit": "gói", "quantity": 30}],
        category="y-te", region="Huế", featured=True)
    c_dung = campaign(
        dung, "Lợp lại mái nhà cho gia đình anh Dũng sau bão",
        "Bão số 4 làm sập mái nhà gia đình anh Dũng ở Hà Tĩnh, cả nhà 5 người (có mẹ già 80 tuổi) đang ở tạm "
        "nhà hàng xóm. Chiến dịch gây quỹ mua tôn, gỗ và trả công thợ để lợp lại mái trước mùa mưa.",
        40_000_000, today - timedelta(days=12), today + timedelta(days=8),
        [{"name": "Tấm tôn", "unit": "tấm", "quantity": 40}],
        category="nha-o", region="Hà Tĩnh")
    c_lan = campaign(
        lan, "Tiếp sức đến trường cho ba con chị Lan",
        "Ba con chị Lan ở Sa Pa có nguy cơ bỏ học vì gia đình mất mùa. Chiến dịch hỗ trợ học phí, sách vở và "
        "áo ấm cho các cháu trong năm học mới.",
        15_000_000, today, today + timedelta(days=60),
        [{"name": "Bộ sách giáo khoa", "unit": "bộ", "quantity": 3},
         {"name": "Áo khoác ấm", "unit": "cái", "quantity": 6},
         {"name": "Vở ô li", "unit": "quyển", "quantity": 60}],
        category="giao-duc", region="Lào Cai", featured=True)
    c_minh = campaign(
        minh, "Phẫu thuật tim cho bé Minh",
        "Bé Minh (9 tuổi, TP. HCM) bị tim bẩm sinh cần phẫu thuật sớm. Bố mẹ là công nhân, thu nhập thấp.",
        80_000_000, today - timedelta(days=40), today + timedelta(days=5), [],
        category="y-te", region="TP. HCM")
    campaign(
        thu, "Xe lăn và vật lý trị liệu cho cô Thu",
        "Cô Thu (Quảng Ngãi) 60 tuổi, sống một mình, bị liệt nửa người sau tai biến.",
        25_000_000, today + timedelta(days=3), today + timedelta(days=45),
        [{"name": "Xe lăn", "unit": "chiếc", "quantity": 1}],
        category="y-te", region="Quảng Ngãi", publish=False)                                 # bản nháp
    # tung: đã duyệt, chưa có chiến dịch → Admin tạo thử ở /admin/campaigns/new

    # --- Quyên góp tiền -----------------------------------------------------------------
    _donate(db, an, c_hoa.id, 5_000_000, message="Chúc chị mau khoẻ, các cháu ngoan!")
    _donate(db, binh, c_hoa.id, 2_000_000, anonymous=True)
    _donate(db, cuong, c_hoa.id, 500_000, message="Một chút tấm lòng.")
    _donate(db, an, c_hoa.id, 300_000, result=None)                                     # đang xử lý
    _donate(db, binh, c_hoa.id, 1_000_000, result=CallbackResult.FAILED)                 # thất bại
    for donor, amount in ((an, 15_000_000), (binh, 12_000_000), (cuong, 8_500_000)):
        _donate(db, donor, c_dung.id, amount)                                            # 35,5/40 triệu
    for donor, amount, anon in ((an, 30_000_000, False), (binh, 25_000_000, True), (cuong, 32_000_000, False)):
        _donate(db, donor, c_minh.id, amount, anonymous=anon, message="Cố lên bé Minh!")  # 87/80 triệu
    campaigns.close_campaign(db, c_minh.id, admin, "Đã đủ kinh phí phẫu thuật, cảm ơn các nhà hảo tâm!", None)

    # --- Hiện vật -----------------------------------------------------------------------
    milk, diapers = c_hoa.needed_items[0].id, c_hoa.needed_items[1].id
    soon = min(today + timedelta(days=5), c_hoa.end_date)

    def pledge(user, c, item, qty, method=DeliveryMethod.DROP_OFF, note=None):
        return in_kind.create_pledge(db, user, PledgeCreate(
            campaign_id=c.id, item_id=item, quantity=qty, delivery_method=method,
            expected_date=soon if c is c_hoa else min(today + timedelta(days=7), c.end_date), note=note,
        ), None)

    pledge(an, c_hoa, milk, 12, DeliveryMethod.POST, note="Sữa Ensure, gửi qua bưu điện")  # chờ hàng
    p2 = pledge(binh, c_hoa, milk, 24)
    in_kind.receive(db, admin, p2.id, ReceiveIn(received_quantity=20, note="Nhận 20/24 hộp, 4 hộp móp"), None)
    p3 = pledge(cuong, c_hoa, diapers, 10)
    in_kind.receive(db, admin, p3.id, ReceiveIn(received_quantity=10), None)
    in_kind.deliver(db, admin, p3.id, _upload("ban-giao.png", _png(120, 200, 160)),
                    "Đã trao tận tay chị Hoa tại nhà", None)
    p4 = pledge(an, c_hoa, diapers, 5)
    in_kind.cancel_by_donor(db, an, p4.id, "Đã gửi tiền thay cho hiện vật", None)
    pledge(binh, c_lan, c_lan.needed_items[1].id, 6, note="Áo khoác size trẻ em 8–12 tuổi")

    # --- Khoản chi (D04) -----------------------------------------------------------------
    def expense(c, amount, days_ago, description, payee, *, public=True, category=None):
        return finance.create_expense(
            db, admin, campaign_id=c.id, amount=amount, spent_on=today - timedelta(days=days_ago),
            description=description, category=category, payee=payee, receipt_public=public,
            file=_upload("hoa-don.pdf", _pdf(description)), ip=None,
        )

    expense(c_hoa, 4_200_000, 10, "Chi phí chạy thận 12 buổi", "Bệnh viện Trung ương Huế", category="y-te")
    expense(c_hoa, 1_350_000, 3, "Thuốc điều trị tháng này", "Nhà thuốc Long Châu Huế",
            public=False, category="y-te")                                          # chứng từ không công khai
    expense(c_dung, 18_000_000, 6, "Mua 40 tấm tôn và gỗ làm khung mái", "Cửa hàng VLXD Hồng Lĩnh",
            category="nha-o")
    wrong = expense(c_dung, 2_000_000, 5, "Công thợ lợp mái (nhập sai)", "Tổ thợ xã Thạch Hà")
    finance.void_expense(db, admin, wrong.id, "Nhập sai số tiền – đã ghi lại khoản đúng", None)
    expense(c_dung, 3_500_000, 5, "Công thợ lợp mái", "Tổ thợ xã Thạch Hà", category="nha-o")
    expense(c_minh, 80_000_000, 2, "Chi phí phẫu thuật tim", "Bệnh viện Nhi Đồng 1", category="y-te")

    return True


def main() -> int:
    with SessionLocal() as db:
        if not seed(db):
            added = attach_missing_covers(db)
            print(f"Đã có dữ liệu demo ({ADMIN_EMAIL}) – bỏ qua."
                  + (f" Đã bổ sung {added} ảnh bìa chiến dịch mẫu." if added else ""))
            return 0
        from app.modules.rag.embeddings import EmbeddingError
        from app.modules.rag.ingest import reindex
        try:
            r = reindex(db)
            rag = f"chatbot: lập chỉ mục {len(r.indexed)} nguồn"
        except EmbeddingError as exc:
            rag = f"chatbot: CHƯA lập chỉ mục ({exc}) – chạy lại python -m app.scripts.rag_index"
    print("Đã tạo dữ liệu demo. Mật khẩu mọi tài khoản: " + PASSWORD)
    print(f"  Admin:        {ADMIN_EMAIL}")
    print("  Nhà hảo tâm:  " + ", ".join(e for e, _ in DONORS))
    print("  Người cần hỗ trợ: hoa.pham@, dung.vo@, lan.dang@, minh.bui@, thu.ho@, tung.phan@,"
          " nam.do@ (chờ duyệt), yen.ngo@ (cần bổ sung), khoa.trinh@ (bị từ chối), mai.anh@ (nháp) …@example.com")
    print("  " + rag)
    return 0


if __name__ == "__main__":
    sys.exit(main())
