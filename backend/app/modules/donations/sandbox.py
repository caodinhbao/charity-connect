"""Cổng thanh toán **giả lập** (QĐ2, FR-DON-09) – chỉ dùng cho demo.

Đóng vai bên thứ ba: hiện trang thanh toán có nút Thành công / Thất bại, rồi gửi callback
**có chữ ký HMAC** về backend qua đúng hàm xử lý callback thật (`service.handle_callback`).
Sau này thay bằng VNPay sandbox chỉ cần đổi phần này, không đổi luồng xác nhận.

Ai có `payment_ref` (ngẫu nhiên 32 ký tự) đều mở được trang – giống link thanh toán thật.
"""

from html import escape

from fastapi import APIRouter, Depends, Form
from fastapi.responses import HTMLResponse
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.db import get_db
from app.core.errors import AppError
from app.modules.donations import service
from app.modules.donations.models import DonationStatus
from app.modules.donations.schemas import CallbackResult

router = APIRouter()

_STYLE = """
body{font-family:system-ui,sans-serif;background:#f3f4f6;margin:0;padding:24px}
.box{max-width:420px;margin:40px auto;background:#fff;border-radius:12px;padding:24px;
box-shadow:0 2px 8px rgba(0,0,0,.08)}
.tag{display:inline-block;background:#fef3c7;color:#92400e;padding:2px 8px;border-radius:6px;
font-size:12px}
.amount{font-size:28px;font-weight:700;margin:16px 0}
button{width:100%;padding:12px;border:0;border-radius:8px;font-size:16px;margin-top:8px;
cursor:pointer}
.ok{background:#16a34a;color:#fff}.fail{background:#dc2626;color:#fff}
a{color:#2563eb}
"""

_STATUS_TEXT = {
    DonationStatus.PENDING: "Đang chờ thanh toán",
    DonationStatus.CONFIRMED: "Thanh toán thành công",
    DonationStatus.FAILED: "Thanh toán thất bại",
}


def _page(body: str, status_code: int = 200, redirect_to: str | None = None) -> HTMLResponse:
    # Sau khi thanh toán: tự quay về trang kết quả của FE sau 2 giây (vẫn có link bấm tay)
    refresh = f"<meta http-equiv='refresh' content='2;url={escape(redirect_to)}'>" if redirect_to else ""
    html = (
        f"<!doctype html><html lang='vi'><head><meta charset='utf-8'>{refresh}"
        "<meta name='viewport' content='width=device-width,initial-scale=1'>"
        f"<title>Sandbox thanh toán</title><style>{_STYLE}</style></head>"
        f"<body><div class='box'><span class='tag'>SANDBOX – KHÔNG TRỪ TIỀN THẬT</span>{body}"
        "</div></body></html>"
    )
    return HTMLResponse(html, status_code=status_code)


def _vnd(amount: int) -> str:
    return f"{amount:,}".replace(",", ".") + " đ"


def _result_url(donation_id: int) -> str:
    return f"{get_settings().frontend_url.rstrip('/')}/donations/{donation_id}/result"


def _back_link(donation_id: int) -> str:
    return f"<p><a href='{escape(_result_url(donation_id))}'>Quay lại CharityConnect</a></p>"


@router.get("/pay/{payment_ref}", response_class=HTMLResponse, summary="Trang thanh toán giả lập")
def pay_page(payment_ref: str, db: Session = Depends(get_db)):
    try:
        d = service.get_by_ref(db, payment_ref)
    except AppError:
        return _page("<h2>Không tìm thấy giao dịch</h2>", 404)

    if d.status != DonationStatus.PENDING:
        return _page(f"<h2>{_STATUS_TEXT[d.status]}</h2>{_back_link(d.id)}")

    ref = escape(payment_ref)
    return _page(
        f"<h2>Thanh toán quyên góp</h2>"
        f"<p>Mã giao dịch: #{d.id} · Chiến dịch #{d.campaign_id}</p>"
        f"<div class='amount'>{_vnd(d.amount)}</div>"
        f"<form method='post' action='/api/v1/sandbox/pay/{ref}'>"
        f"<button class='ok' name='result' value='success'>Thanh toán thành công</button>"
        f"<button class='fail' name='result' value='failed'>Thanh toán thất bại</button>"
        f"</form>"
    )


@router.post("/pay/{payment_ref}", response_class=HTMLResponse, summary="Gửi kết quả giả lập")
def pay_submit(
    payment_ref: str,
    result: CallbackResult = Form(...),
    db: Session = Depends(get_db),
):
    try:
        d = service.get_by_ref(db, payment_ref)
        body, signature = service.build_callback(d, result)
        d, _ = service.handle_callback(db, body, signature)
    except AppError as exc:
        return _page(f"<h2>Lỗi</h2><p>{escape(exc.message)}</p>", exc.status_code)
    return _page(
        f"<h2>{_STATUS_TEXT[d.status]}</h2>"
        f"<div class='amount'>{_vnd(d.amount)}</div>{_back_link(d.id)}",
        redirect_to=_result_url(d.id),
    )
