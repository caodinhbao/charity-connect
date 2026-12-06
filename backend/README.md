# Backend – FastAPI

Python **3.11** · FastAPI · SQLAlchemy 2 · PostgreSQL 16 + pgvector (Docker).

## Cấu trúc (Modular Monolith)

```
backend/
├── app/
│   ├── main.py            # tạo FastAPI app, CORS, /health, gắn router các module
│   ├── core/
│   │   ├── config.py      # Settings đọc từ .env (pydantic-settings)
│   │   └── db.py          # engine, SessionLocal, Base, get_db, check_db
│   └── modules/
│       ├── auth/          # TV1 – đăng nhập, RBAC
│       ├── profiles/      # TV1 – hồ sơ hoàn cảnh, upload
│       ├── verification/  # TV1 – xác minh hồ sơ
│       ├── finance/       # TV1 – thu chi, báo cáo
│       ├── campaigns/     # TV2 – chiến dịch
│       ├── donations/     # TV2 – tiền sandbox + hiện vật
│       ├── audit/         # TV2 – audit log dùng chung
│       └── rag/           # TV1 ingestion/search + TV2 chatbot
├── tests/
├── requirements.txt
└── requirements-dev.txt
```

Mỗi module khi triển khai gồm các file:

| File | Vai trò |
|------|---------|
| `models.py` | Model SQLAlchemy (kế thừa `app.core.db.Base`) |
| `schemas.py` | Schema Pydantic cho request/response |
| `service.py` | Nghiệp vụ; module khác **chỉ gọi qua service**, không truy cập bảng của nhau |
| `router.py` | `APIRouter`, gắn vào `app/main.py` với prefix `/api/v1/<module>` |

## Thành phần dùng chung (B06)

Mọi module dùng chung 3 thứ sau, **không tự viết lại**:

**1. Lỗi API** – [`app/core/errors.py`](app/core/errors.py). Mọi lỗi trả về `{"error": {"code", "message", "details"}}`.

```python
from app.core.errors import NotFoundError, ConflictError, ForbiddenError

raise NotFoundError("Không tìm thấy chiến dịch")
raise ConflictError("Hồ sơ đã có chiến dịch đang mở", code="campaign_already_open")
```

| Lớp | HTTP | `code` mặc định |
|-----|------|-----------------|
| `BadRequestError` | 400 | `bad_request` |
| `UnauthorizedError` | 401 | `unauthorized` |
| `ForbiddenError` | 403 | `forbidden` |
| `NotFoundError` | 404 | `not_found` |
| `ConflictError` | 409 | `conflict` (sai trạng thái, trùng dữ liệu) |
| *(Pydantic tự kiểm tra)* | 422 | `validation_error`, `details` = `[{field, location, message, type}]` |
| *(lỗi không lường trước)* | 500 | `internal_error` – không lộ chi tiết, chỉ ghi log server |

**2. Phân trang** – [`app/core/pagination.py`](app/core/pagination.py). Query `?page=1&page_size=20` (tối đa 100).

```python
@router.get("", response_model=Page[CampaignOut])
def list_campaigns(params: PageParams = Depends(), db: Session = Depends(get_db)):
    stmt = select(Campaign).where(Campaign.status == "published").order_by(Campaign.id.desc())
    return paginate(db, stmt, params)
# → {"items": [...], "total": 42, "page": 1, "page_size": 20, "total_pages": 3}
```

**3. Audit log** – [`app/modules/audit/service.py`](app/modules/audit/service.py). Gọi **trong cùng transaction** với thay đổi dữ liệu; `record_audit` không commit.

```python
from app.modules.audit.service import record_audit, client_ip

record_audit(db, actor_id=user.id, action="campaign.publish", entity_type="campaign",
             entity_id=campaign.id, before={"status": "draft"}, after={"status": "published"},
             ip_address=client_ip(request))
db.commit()
```

- `action` đặt theo dạng `<entity>.<động từ>`: `campaign.publish`, `donation.confirm`, `profile.approve`…
- `actor_id=None` = hệ thống tự làm (callback thanh toán, tự đóng chiến dịch).
- Trường `password`, `password_hash`, `token`, `access_token`, `secret` tự bị che thành `***`.

## Xác thực & phân quyền (B04)

| API | Mô tả |
|-----|-------|
| `POST /api/v1/auth/register` | `{email, password, full_name, phone?}` → tạo tài khoản vai trò `user` + trả token. Mật khẩu ≥ 8 ký tự, có chữ và số |
| `POST /api/v1/auth/login` | `{email, password}` → `{access_token, token_type, expires_in, user}` |
| `GET /api/v1/auth/me` | Thông tin người đang đăng nhập |

- Gửi token qua header `Authorization: Bearer <access_token>`. Trên `/docs` bấm **Authorize** và dán token.
- Đăng xuất: FE xoá token đã lưu (JWT không lưu phía server).
- Mã lỗi: `invalid_credentials` (401, sai email **hoặc** mật khẩu – không nói rõ cái nào), `account_disabled` (403), `email_taken` (409), `token_expired` / `invalid_token` (401).

Bảo vệ API ở module khác:

```python
from app.modules.auth.dependencies import get_current_user, get_optional_user, require_admin

@router.post("")                                   # chỉ Admin
def create_campaign(..., admin: User = Depends(require_admin)): ...

@router.post("/{id}/donations")                     # phải đăng nhập
def donate(..., user: User = Depends(get_current_user)): ...

@router.get("")                                     # khách cũng xem được
def list_campaigns(..., user: User | None = Depends(get_optional_user)): ...
```

Quyền luôn đọc từ DB mỗi request (không tin `role` trong token): khoá tài khoản hay hạ quyền có hiệu lực ngay.

**Tạo Admin** (API đăng ký không tạo được Admin):

```bash
python -m app.scripts.create_admin --email admin@example.com --password Admin12345 --name "Admin"
# Docker:
docker compose exec backend python -m app.scripts.create_admin --email admin@example.com --password Admin12345
```

Email đã tồn tại → nâng lên Admin, giữ nguyên mật khẩu cũ.

> Khi `ENVIRONMENT=production`, app không khởi động nếu `JWT_SECRET` vẫn là giá trị mặc định hoặc ngắn hơn 32 ký tự. Tạo khoá: `python -c "import secrets; print(secrets.token_urlsafe(48))"`.

## Hồ sơ hoàn cảnh (C01)

Mọi API đều cần đăng nhập. Prefix `/api/v1/profiles`.

| API | Ai | Mô tả |
|-----|----|-------|
| `POST ""` | User | Tạo hồ sơ `draft`; các trường đều tuỳ chọn (lưu nháp) |
| `GET ""` | User | Hồ sơ **của tôi** (phân trang) |
| `GET /{id}` | Chủ hồ sơ, Admin | Chi tiết + danh sách minh chứng + `review_note` (lý do Admin ghi) |
| `PATCH /{id}` | Chủ hồ sơ | Sửa khi `draft` / `need_more_info`; chỉ gửi trường cần đổi |
| `POST /{id}/submit` | Chủ hồ sơ | Gửi → `submitted`. Phải đủ `full_name, phone, address, situation, support_needs` và ≥ 1 minh chứng |
| `POST /{id}/documents` | Chủ hồ sơ | Upload `multipart/form-data`, field `file` |
| `GET /{id}/documents/{doc_id}` | Chủ hồ sơ, Admin | Tải file (luôn dạng tải về, không hiển thị trực tiếp) |
| `DELETE /{id}/documents/{doc_id}` | Chủ hồ sơ | Xoá minh chứng khi còn sửa được |

- Người khác truy cập hồ sơ → **404** (không lộ hồ sơ có tồn tại). Admin sửa nội dung → 403.
- Trạng thái: `draft → submitted → (C03) approved / rejected / need_more_info → submitted …`. Client không tự đặt được `status`.
- Mã lỗi: `profile_incomplete` (400, `details.missing` = các trường còn thiếu, có thể gồm `documents`), `profile_not_editable` (409), `too_many_documents` (409, tối đa 10), `file_too_large`, `file_type_not_allowed`, `file_empty` (400), `file_missing` (404).
- Audit log chỉ ghi **tên trường** đã đổi và trạng thái, không ghi nội dung riêng tư.

**Upload file** – [`app/core/uploads.py`](app/core/uploads.py), dùng lại cho minh chứng bàn giao (D02), chứng từ chi (D06):

- Chỉ nhận JPG, PNG, PDF, xác định bằng **nội dung file** (không tin tên/Content-Type). Tối đa `MAX_UPLOAD_MB` (mặc định 5).
- Lưu vào `UPLOAD_DIR` với tên ngẫu nhiên; thư mục này **không** được phục vụ tĩnh. Trong Docker là volume `uploads`.

## Xác minh hồ sơ (C03)

Chỉ Admin. Prefix `/api/v1/verification`.

| API | Mô tả |
|-----|-------|
| `GET /profiles?status=&q=` | Danh sách hồ sơ (không gồm bản nháp), gửi sớm nhất lên trước. `q` tìm theo mã hồ sơ hoặc họ tên |
| `GET /profiles/{id}` | Chi tiết hồ sơ + minh chứng + `decisions` (lịch sử quyết định) |
| `POST /profiles/{id}/decision` | `{decision, note}` với `decision` = `approve` / `reject` / `request_info` |

```
submitted ──approve──────▶ approved        (được tạo chiến dịch)
          ──reject───────▶ rejected        (bắt buộc note)
          ──request_info─▶ need_more_info  (bắt buộc note) → chủ hồ sơ sửa, gửi lại → submitted
```

- Chỉ quyết định được hồ sơ `submitted`; khác đi → 409 `profile_status_changed` (Admin khác đã xử lý → tải lại).
- Thiếu `note` khi `reject` / `request_info` → 422. `note` hiện cho chủ hồ sơ qua `review_note`.
- Mỗi quyết định lưu vào bảng `verification_decisions` và ghi audit `profile.approve` / `profile.reject` / `profile.request_info`.
- Tải minh chứng: Admin dùng `GET /api/v1/profiles/{id}/documents/{doc_id}`.

Module khác dùng qua service:

```python
from app.modules.profiles.service import get_approved_profile

profile = get_approved_profile(db, data.profile_id)  # 404 / 409 profile_not_approved
```

## Chiến dịch (C05)

Prefix `/api/v1/campaigns`.

| API | Ai | Mô tả |
|-----|----|-------|
| `GET ""` | Mọi người | Danh sách: `q` (tiêu đề), `category`, `region`, `status`, `featured`, `sort` = `newest` / `ending_soon` / `near_goal`, phân trang |
| `GET /stats` | Mọi người | Trang chủ: tổng tiền đã xác nhận, số chiến dịch, đang nhận quyên góp, hiện vật đã nhận |
| `GET /featured` | Mọi người | Tối đa 6 chiến dịch đang nhận quyên góp: Admin đánh dấu nổi bật trước, rồi gần đạt mục tiêu (chưa đạt trước) |
| `GET /filters` | Mọi người | Danh mục, khu vực đang có (không tính bản nháp) – cho ô lọc S-C02 |
| `GET /{id}` | Mọi người | Chi tiết: mục tiêu, đã nhận, `progress_percent` (có thể > 100), `days_left`, `is_accepting_donations`, hiện vật cần |
| `GET /{id}/cover` | Mọi người | Ảnh bìa |
| `GET /eligible-profiles` | Admin | Hồ sơ `approved` chưa có chiến dịch mở |
| `POST ""` | Admin | Tạo nháp từ hồ sơ đã duyệt |
| `PATCH /{id}` | Admin | Sửa nháp; đã công khai chỉ sửa `description`, `is_featured` |
| `POST /{id}/publish` | Admin | `draft → published` (kiểm tra lại hồ sơ còn `approved`) |
| `POST /{id}/close` | Admin | Đóng sớm, bắt buộc `reason` |
| `PUT /{id}/cover` | Admin | Tải ảnh bìa JPG/PNG |

- Khách chỉ thấy `published`, `closed`; `draft` → 404. Chỉ Admin thấy `profile_id`. API **không bao giờ** trả dữ liệu hồ sơ.
- `status` trả về là trạng thái **hiển thị**: `published` mà quá `end_date` (theo ngày Việt Nam) → `closed`. Admin xem thêm `stored_status`.
- Mỗi hồ sơ tối đa 1 chiến dịch `draft`/`published` (index `uq_campaigns_open_profile`). Chiến dịch hết hạn tự được đóng hẳn khi tạo chiến dịch mới cho hồ sơ đó.
- Mã lỗi: `profile_not_approved`, `campaign_already_open`, `invalid_status_transition`, `campaign_field_locked`, `campaign_closed` (409); `end_date_in_past`, `invalid_dates` (400).
- Audit: `campaign.create`, `campaign.update`, `campaign.publish`, `campaign.close`, `campaign.set_cover`, `campaign.expire`.

Module donations dùng:

```python
from app.modules.campaigns.service import add_raised_amount, get_campaign_for_donation

campaign = get_campaign_for_donation(db, campaign_id)  # 404 / 409 campaign_not_accepting
add_raised_amount(db, campaign_id, amount)             # trong transaction xác nhận giao dịch
```

## Quyên góp tiền qua sandbox (D01)

Prefix `/api/v1/donations` (+ trang sandbox `/api/v1/sandbox`).

| API | Ai | Mô tả |
|-----|----|-------|
| `POST ""` | Đã đăng nhập | `{campaign_id, amount, message?, is_anonymous, idempotency_key}` → giao dịch `pending` + `payment_url` |
| `GET /{id}` | Người quyên góp, Admin | Trạng thái giao dịch (trang kết quả hỏi lại định kỳ khi còn `pending`) |
| `GET /me` | Đã đăng nhập | Lịch sử quyên góp của tôi |
| `GET /campaigns/{campaign_id}/donors` | Mọi người | Người ủng hộ: chỉ `confirmed`, ẩn danh hiện "Ẩn danh" |
| `GET ""` | Admin | Mọi giao dịch, lọc `campaign_id`, `status` |
| `POST /callback` | Cổng thanh toán | Body JSON `{payment_ref, result: success/failed, amount}`, header `X-Signature` = HMAC-SHA256 hex của body |
| `GET/POST /api/v1/sandbox/pay/{ref}` | Ai có link | Trang thanh toán giả lập: nút Thành công / Thất bại → gửi callback có chữ ký |

Luồng FE: tạo giao dịch → mở `payment_url` → sandbox chuyển về `FRONTEND_URL/donations/{id}/result` → FE gọi `GET /donations/{id}` đến khi hết `pending`.

- **Idempotency**: `idempotency_key` (8–64 ký tự `A-Z a-z 0-9 _ -`, FE sinh UUID mỗi lần bấm Thanh toán). Cùng key → trả giao dịch cũ (200); cùng key nhưng khác chiến dịch/số tiền → 409 `idempotency_key_reused`. Key duy nhất **theo từng người**. Thử lại sau khi thất bại → key mới.
- **Callback**: sai chữ ký → 401 `invalid_signature`; sai số tiền → 400 `amount_mismatch` (giữ `pending`); trùng → 200 `outcome: duplicate`, không cộng lần hai. Mọi callback ghi vào `payment_callbacks`.
- `confirmed` → cộng `campaigns.raised_amount` **trong cùng transaction**; `pending`/`failed` không bao giờ được cộng.
- Số tiền: số nguyên VND, 10.000 – 1.000.000.000. Chiến dịch nháp → 404; đã đóng/hết hạn/chưa bắt đầu → 409 `campaign_not_accepting`.
- Giao dịch `confirmed`/`failed` **không sửa, không xoá được** – trigger DB chặn (BR-D05).
- Audit: `donation.create`, `donation.confirm`, `donation.fail` (actor = hệ thống).
- Production: đặt `PAYMENT_WEBHOOK_SECRET` ngẫu nhiên ≥ 32 ký tự, nếu không app không khởi động.

## Quyên góp hiện vật (D02)

Prefix `/api/v1/in-kind`. Trạng thái: `pledged → received → delivered`, `pledged → cancelled` (BR-D07).

| Endpoint | Ai | Việc |
|----------|----|------|
| `POST ""` | Đã đăng nhập | Cam kết: `campaign_id`, `item_id` (món trong `needed_items`), `quantity`, `delivery_method` (`drop_off`/`post`), `expected_date`, `note` → trả kèm `instructions` (hướng dẫn gửi hàng) |
| `GET /me` | Đã đăng nhập | Cam kết của tôi (có tên món, đơn vị, tên chiến dịch) |
| `GET /{id}` | Người cam kết, Admin | Chi tiết |
| `POST /{id}/cancel` | Người cam kết | Huỷ khi còn `pledged` (lý do tuỳ chọn) |
| `GET ""` | Admin | Lọc `campaign_id`, `item_id`, `status`, `overdue` |
| `POST /{id}/receive` | Admin | Đã tiếp nhận: `received_quantity` (có thể khác số cam kết – BR-D09), `note` |
| `POST /{id}/deliver` | Admin | Đã bàn giao: multipart `file` (JPG/PNG/PDF, **bắt buộc**) + `note` |
| `POST /{id}/admin-cancel` | Admin | Huỷ cam kết **quá ngày dự kiến**, bắt buộc `reason` |
| `GET /{id}/proof` | Người cam kết, Admin | Tải minh chứng bàn giao |

- Tiến độ trên `GET /campaigns/{id}` → `needed_items[]`: `pledged_quantity` (đã cam kết, trừ cam kết huỷ), `received_quantity` (đã nhận thực tế), `remaining_quantity` = cần − đã nhận (BR-D08). Cập nhật cùng transaction với việc đổi trạng thái.
- Chỉ cam kết vào chiến dịch đang nhận quyên góp (409 `campaign_not_accepting`); `expected_date` từ hôm nay đến `end_date` (400 `invalid_expected_date`); món không thuộc chiến dịch → 400 `item_not_in_campaign`. Chiến dịch đóng rồi vẫn tiếp nhận/bàn giao được cam kết cũ.
- Sai thứ tự (bàn giao khi chưa nhận, huỷ khi đã nhận…) → 409 `invalid_status_transition` với `details: {from, to}`; thiếu minh chứng → 400 `proof_required`.
- Trigger DB chặn chuyển sai thứ tự, sửa khi đã `delivered`/`cancelled`, và xoá cam kết.
- Audit: `in_kind.pledge`, `in_kind.cancel`, `in_kind.admin_cancel`, `in_kind.receive`, `in_kind.deliver`.
- Hướng dẫn gửi hàng lấy địa chỉ từ `IN_KIND_DROPOFF_ADDRESS`.

## Thu chi công khai (D04)

Prefix `/api/v1/finance`. **Khoản thu** = giao dịch quyên góp `confirmed` (đọc qua `donations.service`, không có bảng thu riêng) → báo cáo luôn khớp số "đã nhận" của chiến dịch; pending/failed không tính. **Khoản chi** = bảng `expenses` do Admin ghi.

| Endpoint | Ai | Mô tả |
|----------|----|-------|
| `GET /summary?campaign_id=&from=&to=` | Mọi người | Tổng thu, tổng chi, số dư (+ thông tin chiến dịch khi lọc 1 chiến dịch). Ngày theo giờ Việt Nam |
| `GET /campaigns` | Mọi người | Thu – chi – số dư từng chiến dịch đã công khai (phân trang) |
| `GET /ledger?campaign_id=&from=&to=&type=income\|expense` | Mọi người | Danh sách thu + chi trộn theo ngày, mới nhất trước. Mã đối soát `GD-<id>` / `CHI-<id>`; thu ẩn danh hiện "Quyên góp ẩn danh" |
| `GET /expenses/{id}/receipt` | Mọi người / Admin | Chứng từ: khách chỉ tải được chứng từ **công khai** của khoản chi còn hiệu lực; Admin tải mọi chứng từ |
| `POST /expenses` (multipart) | Admin | `campaign_id, amount, spent_on, description, category?, payee?, receipt_public, file` |
| `GET /expenses?campaign_id=&status=` | Admin | Mọi khoản chi, kể cả đã huỷ |
| `POST /expenses/{id}/void` `{reason}` | Admin | Huỷ khoản ghi sai (bắt buộc lý do) |
| `PUT /expenses/{id}/receipt-visibility` `{public}` | Admin | Bật/tắt công khai chứng từ |

Quy tắc:
- Chỉ chiến dịch đã công khai (published/closed); nháp → 404, không xuất hiện trong báo cáo.
- Bắt buộc chứng từ JPG/PNG/PDF (400 `receipt_required`). Chứng từ mặc định **không** công khai – có thể chứa thông tin cá nhân.
- Ngày chi từ ngày bắt đầu chiến dịch đến hôm nay (400 `invalid_spent_on`).
- Tổng chi không vượt tổng thu đã xác nhận (409 `insufficient_balance`, `details.balance`); khoá dòng chiến dịch khi ghi để 2 khoản chi đồng thời không cùng vượt.
- **Không sửa, không xoá**: ghi sai → huỷ (`voided`) rồi ghi khoản mới. Khoản đã huỷ không tính vào tổng chi, không hiện ở báo cáo công khai, Admin vẫn xem được. Trigger DB chặn sửa nội dung/số tiền/chứng từ, sửa khoản đã huỷ và xoá.
- Audit: `expense.create`, `expense.void`, `expense.receipt_visibility`.

## Chatbot RAG (E01–E03)

Prefix `/api/v1/rag`. Dữ liệu **chỉ gồm thông tin công khai**: FAQ/quy trình (`app/modules/rag/data/faq.md`) và chiến dịch đã công khai. Không bao giờ có hồ sơ hoàn cảnh, giao dịch, người dùng.

| Endpoint | Ai | Việc |
|----------|----|------|
| `POST /chat` | Mọi người | `{question (≤ 500 ký tự), history: [{role, content}]}` → `{status: answered / no_info / refused, answer, sources: [{title, url, source_type}]}` |
| `GET /search?q=&k=` | Mọi người | Tìm kiếm ngữ nghĩa (E02): nguồn + đoạn trích + điểm |
| `GET /faq` | Mọi người | Danh sách FAQ (trang `/faq` của FE; nguồn chatbot link tới `/faq#<mã>`) |
| `POST /reindex?full=` | Admin | Lập chỉ mục lại (sau khi sửa FAQ, công khai/sửa chiến dịch) |

Luồng `POST /chat`:
1. Hỏi thông tin riêng tư của người nhận (CCCD, SĐT, địa chỉ, giấy tờ, tài khoản…) → `refused`, không tìm, không gọi LLM (`guard.py`).
2. Tìm nguồn (pgvector, cosine). Không nguồn nào đạt ngưỡng → `no_info`, **không gọi LLM**.
3. Gemini trả lời CHỈ từ nguồn, kèm số trích dẫn `[1]`; số liệu chiến dịch (đã nhận, còn bao nhiêu ngày, hiện vật) và **thu chi công khai** (tổng thu đã xác nhận, tổng chi, số dư, 3 khoản chi gần nhất – BR-R01) lấy **trực tiếp từ DB** lúc trả lời, không lấy từ chỉ mục.
4. Giới hạn 10 câu/phút mỗi người/IP (`429 rate_limited`); LLM lỗi/quá thời gian → `503 llm_unavailable` (FE cho thử lại).
5. Server **không lưu** câu hỏi/câu trả lời; lịch sử do trình duyệt gửi kèm (≤ 6 lượt gần nhất được dùng).

**Cấu hình** (`.env`):

| Biến | Mặc định | Ghi chú |
|------|----------|---------|
| `LLM_API_KEY` | trống | Key Google AI Studio. **Trống = chế độ cục bộ**: embedding băm từ ngữ (chỉ khớp theo từ) + câu trả lời trích nguyên văn nguồn – đủ chạy dev/test/CI |
| `LLM_MODEL` | `gemini-2.5-flash` | Model sinh câu trả lời |
| `EMBEDDING_MODEL` | `gemini-embedding-001` | Vector 768 chiều |
| `RAG_MIN_SCORE` | trống | Ngưỡng cosine; trống = 0.6 (Gemini) / 0.1 (cục bộ) |
| `CHAT_RATE_LIMIT_PER_MINUTE` | `10` | |

**Lập chỉ mục** (E01): backend Docker tự chạy khi khởi động (tắt bằng `RUN_RAG_INDEX=0`). Chạy tay:

```bash
python -m app.scripts.rag_index          # chỉ nguồn mới/đổi
python -m app.scripts.rag_index --full   # làm lại tất cả – BẮT BUỘC sau khi thêm/đổi LLM_API_KEY hoặc EMBEDDING_MODEL
```

Mỗi đoạn lưu tên model embedding; tìm kiếm chỉ so với đoạn cùng model, nên đổi model mà chưa lập chỉ mục lại thì chatbot trả `no_info`.

### Bộ kiểm thử chatbot (E06)

25 câu hỏi trong [`app/modules/rag/data/eval_cases.json`](app/modules/rag/data/eval_cases.json): trả lời đúng nguồn FAQ, đúng chiến dịch (kể cả hỏi thu chi), từ chối câu hỏi riêng tư, báo không có thông tin với câu ngoài phạm vi, không trích chiến dịch nháp. Cần đã seed + lập chỉ mục.

```bash
python -m app.scripts.rag_eval              # in ĐẠT/LỖI từng câu + tỉ lệ; < 80% → mã thoát 1
python -m app.scripts.rag_eval --delay 4    # Gemini gói free: chờ giữa các câu tránh vượt hạn mức
```

| Chế độ | Kết quả (dữ liệu demo) |
|--------|------------------------|
| Cục bộ (không có `LLM_API_KEY`) | 24/25 – chỉ trượt câu diễn đạt khác hẳn nguồn ("gửi sữa, quần áo" ↔ "hiện vật") |
| Gemini | Chạy lệnh trên sau khi có key |

`tests/test_rag_eval.py` chạy bộ này ở chế độ cục bộ trong CI (≥ 80%, nhóm từ chối / ngoài phạm vi / chiến dịch nháp phải đạt 100%). Thêm mục FAQ (E05) → thêm câu hỏi tương ứng.

## Lưu file upload

`app/core/uploads.py`: kiểm tra loại file theo nội dung (JPG/PNG/PDF), giới hạn `MAX_UPLOAD_MB`, tên lưu ngẫu nhiên, **không có link công khai** – file luôn trả qua API có kiểm tra quyền (`read_file` + `file_response`).

| `CLOUDINARY_URL` | Nơi lưu |
|------------------|---------|
| trống (dev, test, Docker có volume `uploads`) | Ổ đĩa `UPLOAD_DIR` |
| `cloudinary://<key>:<secret>@<cloud>` (Render free) | Cloudinary, kiểu `authenticated` + `raw`, thư mục `CLOUDINARY_FOLDER`; backend tải về bằng link ký rồi trả cho người dùng |

Tên lưu của file trên Cloudinary có tiền tố `cld:` → đổi nơi lưu thì file cũ vẫn đọc được. Cloudinary lỗi → `503 storage_unavailable`.

## Chạy sau reverse proxy

`TRUSTED_PROXY_HOPS` = số proxy đứng trước backend (Render: `1`). Mặc định `0`: bỏ qua `X-Forwarded-For` (người dùng tự gửi được → giả IP để vượt giới hạn lượt hỏi chatbot, ghi IP giả vào audit log).

## Bảo mật (F03)

Đã rà: tài liệu hồ sơ, token, file upload, log, dữ liệu công khai. Test: `tests/test_security.py`.

| Hạng mục | Cách xử lý |
|----------|------------|
| Dò mật khẩu | Sai `LOGIN_MAX_FAILURES` (5) lần cho cùng email + IP → `429 too_many_login_attempts` trong `LOGIN_LOCKOUT_MINUTES` (15). Email không tồn tại bị đếm như email thật (không dùng 429 để dò email) |
| Tài liệu hồ sơ, minh chứng bàn giao | Chỉ chủ sở hữu + Admin tải được; người khác nhận 404 (không lộ là có tồn tại). Tải về dạng `attachment` + `nosniff` |
| Token | JWT 60 phút, quyền đọc lại từ DB mỗi request (khoá tài khoản có hiệu lực ngay); production bắt buộc `JWT_SECRET` ≥ 32 ký tự. Không ghi token/mật khẩu vào log, không đưa token lên URL |
| Header | Mọi response: `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, CSP chặt (trừ `/docs`); request có token → `Cache-Control: no-store`; production → HSTS |
| Request lớn | `Content-Length` > `MAX_REQUEST_MB` (6) → `413` trước khi đọc body |
| Lỗi | Lỗi 500 chỉ trả thông báo chung, chi tiết ghi log server; lỗi validation không trả lại dữ liệu đã nhập |
| Dữ liệu công khai / chatbot | Chiến dịch công khai và chỉ mục RAG không chứa SĐT, địa chỉ, giấy tờ của người nhận; audit log che mật khẩu, token |

Chưa làm (chấp nhận cho MVP): token ở `localStorage` (giảm rủi ro bằng cách không chèn HTML thô ở FE); giới hạn lượt lưu trong bộ nhớ, chỉ đúng khi chạy 1 tiến trình; chưa giới hạn số lần đăng ký.

## Chạy trên máy

Yêu cầu: Python 3.11, Docker Desktop (đang chạy).

```bash
# 1. Ở gốc repo: tạo .env và bật database
cp .env.example .env
docker compose up -d db          # hoặc: docker-compose up -d db

# 2. Cài backend
cd backend
python -m venv .venv
# Windows (PowerShell): .venv\Scripts\Activate.ps1
# Windows (Git Bash):   source .venv/Scripts/activate
# macOS/Linux:          source .venv/bin/activate
pip install -r requirements-dev.txt

# 3. Tạo bảng
alembic upgrade head

# 4. Chạy
uvicorn app.main:app --reload    # http://localhost:8000/docs
```

Kiểm tra: mở http://localhost:8000/health

- `200 {"status": "ok", "database": "ok"}` → API và database đều chạy.
- `503 {"status": "degraded", "database": "unavailable"}` → API chạy nhưng chưa kết nối được database (kiểm tra Docker và `DATABASE_URL` trong `.env`).

## Migration (Alembic)

URL database lấy từ `DATABASE_URL` trong `.env`.

```bash
alembic upgrade head                              # cập nhật DB lên bản mới nhất
alembic downgrade -1                              # lùi 1 migration
alembic revision --autogenerate -m "add campaigns" # sinh migration từ model
alembic check                                     # báo lỗi nếu model đã đổi mà chưa có migration
```

Khi thêm model mới:
1. Viết model trong `app/modules/<module>/models.py` (kế thừa `Base`).
2. Thêm dòng import vào `app/models.py` — **quên bước này thì autogenerate không thấy bảng**.
3. `alembic revision --autogenerate -m "..."`, **đọc lại file sinh ra** (Alembic không tự sinh trigger, extension, xoá enum…), rồi `alembic upgrade head`.
4. Không sửa migration đã merge vào `main`; muốn đổi thì tạo migration mới.

Bảng hiện có:

| Bảng | Ghi chú |
|------|---------|
| `users` | Khung tối thiểu: email (duy nhất, không phân biệt hoa thường), password_hash, full_name, phone, role (`user`/`admin`), is_active. TV1 bổ sung cột khi làm B04 |
| `audit_logs` | Chỉ thêm: trigger trong DB chặn UPDATE/DELETE/TRUNCATE. `actor_id` NULL = hệ thống |
| `beneficiary_profiles` | Hồ sơ hoàn cảnh (dữ liệu riêng tư). `status` = `draft/submitted/need_more_info/approved/rejected` |
| `profile_documents` | Minh chứng của hồ sơ; chỉ lưu tên file ngẫu nhiên, file nằm trong `UPLOAD_DIR` |
| `verification_decisions` | Lịch sử quyết định xác minh: admin, quyết định, trạng thái trước/sau, lý do |
| `campaigns` | Chiến dịch công khai; tiền là BIGINT (VND); `raised_amount` = tổng giao dịch `confirmed` |
| `campaign_needed_items` | Hiện vật chiến dịch cần: tên, đơn vị, số lượng, `pledged_quantity`, `received_quantity` |
| `donations` | Quyên góp tiền: `pending → confirmed / failed`; UNIQUE `(donor_id, idempotency_key)`; trigger chặn sửa/xoá khi đã chốt |
| `payment_callbacks` | Nhật ký callback thanh toán: chữ ký hợp lệ?, kết quả `applied / duplicate / rejected` |
| `rag_documents` | Nguồn công khai cho chatbot (FAQ, chiến dịch): tiêu đề, link, băm nội dung, model embedding |
| `rag_chunks` | Đoạn văn + vector 768 chiều (pgvector, chỉ mục HNSW cosine) |
| `in_kind_pledges` | Cam kết hiện vật: số cam kết + số thực nhận, cách gửi, ngày dự kiến, minh chứng bàn giao; trigger chặn chuyển sai thứ tự |

Extension `vector` (pgvector) được bật sẵn cho module RAG.

## Test

```bash
cd backend
pytest -q
```

- Test đánh dấu `db` chạy trên database riêng `charity_connect_test` (tự xoá và tạo lại mỗi lần chạy, không đụng dữ liệu dev). Đổi bằng biến `TEST_DATABASE_URL` nếu cần.
- Nếu Postgres không chạy, các test này tự **skip**; chỉ chạy test không cần DB: `pytest -m "not db"`.
