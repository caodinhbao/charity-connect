# Đặc tả yêu cầu phần mềm – CharityConnect (A02)

> **Trạng thái:** Bản nháp Ngày 2 (19/11/2026).
> Mục 3.2 (yêu cầu chức năng module TV2) và phần yêu cầu phi chức năng TV2 phụ trách đã viết. TV1 bổ sung mục 3.1 và các yêu cầu phi chức năng ghi "TV1".
> Phạm vi, tác nhân, quy tắc nghiệp vụ: [scope-mvp.md](scope-mvp.md) · Use Case: [use-cases.md](use-cases.md)

## 1. Giới thiệu

### 1.1. Mục đích
Mô tả yêu cầu chức năng và phi chức năng của CharityConnect – nền tảng kết nối từ thiện có xác minh hồ sơ, quyên góp minh bạch và chatbot RAG. Tài liệu là cơ sở cho thiết kế (ERD, API contract), kiểm thử và nghiệm thu.

### 1.2. Quy ước mã yêu cầu

| Tiền tố | Ý nghĩa |
|---------|---------|
| `FR-AUTH`, `FR-PRO`, `FR-VER`, `FR-FIN`, `FR-RAGD` | Yêu cầu chức năng module TV1 |
| `FR-CAM`, `FR-DON`, `FR-INK`, `FR-AUD`, `FR-CHAT` | Yêu cầu chức năng module TV2 (chiến dịch, tiền, hiện vật, audit, chatbot) |
| `NFR-xxx` | Yêu cầu phi chức năng |

Mức ưu tiên: **P1** = bắt buộc cho MVP · **P2** = nên có · **P3** = làm nếu còn thời gian.

## 2. Tổng quan

- Kiến trúc: Modular Monolith – Next.js (FE) + FastAPI (BE) + PostgreSQL/pgvector.
- Tác nhân: Khách, Nhà hảo tâm, Người cần giúp đỡ, Admin; hệ thống ngoài: sandbox thanh toán (giả lập), dịch vụ LLM.
- Ràng buộc: nhóm 2 người, 14 tuần; không mobile, không microservices, không AI tự xác minh; chỉ tiếng Việt.

## 3. Yêu cầu chức năng

### 3.1. Module TV1 (auth, profiles, verification, finance, rag dữ liệu)

> TV1 bổ sung.

### 3.2. Module TV2

#### 3.2.1. Chiến dịch – `FR-CAM` (UC05)

| Mã | Yêu cầu | Ưu tiên | Nguồn |
|----|---------|---------|-------|
| FR-CAM-01 | Admin tạo chiến dịch **chỉ** từ hồ sơ `approved`; một hồ sơ tối đa 1 chiến dịch đang mở | P1 | BR-C01 |
| FR-CAM-02 | Chiến dịch gồm: tiêu đề, mô tả công khai, mục tiêu tiền (VND, số nguyên > 0), danh sách hiện vật cần (tên, đơn vị, số lượng), ngày bắt đầu/kết thúc, ảnh bìa, danh mục, khu vực | P1 | UC05 |
| FR-CAM-03 | Trạng thái `draft → published → closed`, không quay lại `draft` | P1 | BR-C02 |
| FR-CAM-04 | Admin sửa được chiến dịch `draft`; sau `published` chỉ sửa mô tả/ảnh, không sửa mục tiêu | P2 | UC05-A1 |
| FR-CAM-05 | Admin đóng sớm chiến dịch kèm lý do; quá `end_date` hệ thống tự coi là `closed` | P1 | QĐ3a |
| FR-CAM-06 | Khách/Nhà hảo tâm chỉ xem chiến dịch `published`, `closed`; `draft` chỉ Admin xem | P1 | BR-C03 |
| FR-CAM-07 | Danh sách chiến dịch: tìm theo tên, lọc danh mục/khu vực/trạng thái, sắp xếp (mới nhất, sắp hết hạn, gần đạt mục tiêu), phân trang | P1 | S-C02 |
| FR-CAM-08 | Chi tiết chiến dịch hiển thị: mục tiêu, số đã nhận (chỉ tiền `confirmed`), % tiến độ (cho phép >100%), số ngày còn lại, tiến độ hiện vật (đã cam kết / đã nhận), danh sách người ủng hộ | P1 | BR-C06, QĐ3b |
| FR-CAM-09 | Trang chủ hiển thị số liệu tổng và tối đa 6 chiến dịch nổi bật (Admin đánh dấu, hoặc gần đạt mục tiêu) | P2 | S-C01 |
| FR-CAM-10 | Mô tả công khai không chứa dữ liệu riêng tư của hồ sơ; API chiến dịch không trả các trường riêng tư | P1 | BR-C05 |

#### 3.2.2. Quyên góp tiền – `FR-DON` (UC06)

| Mã | Yêu cầu | Ưu tiên | Nguồn |
|----|---------|---------|-------|
| FR-DON-01 | Chỉ người đã đăng nhập được quyên góp | P1 | QĐ1 |
| FR-DON-02 | Chỉ quyên góp vào chiến dịch `published` chưa hết hạn | P1 | BR-D04 |
| FR-DON-03 | Số tiền: số nguyên VND ≥ 10.000; kèm lời nhắn (≤ 200 ký tự) và tuỳ chọn ẩn danh | P1 | BR-D03 |
| FR-DON-04 | Tạo giao dịch `pending` với `idempotency_key`; cùng key → trả về giao dịch cũ | P1 | BR-D02 |
| FR-DON-05 | Trạng thái `pending → confirmed | failed`, chỉ đổi qua callback hợp lệ (có chữ ký, đúng số tiền) | P1 | BR-D01 |
| FR-DON-06 | Callback trùng không làm thay đổi trạng thái hay cộng tiền lần hai | P1 | BR-D02 |
| FR-DON-07 | Số "đã nhận" của chiến dịch = tổng giao dịch `confirmed` | P1 | BR-C06 |
| FR-DON-08 | Trang kết quả hiển thị đúng 3 trạng thái: đang xử lý / thành công / thất bại (có nút thử lại) | P1 | S-D02 |
| FR-DON-09 | Sandbox giả lập: trang thanh toán có nút Thành công/Thất bại, gửi callback có chữ ký HMAC về backend | P1 | QĐ2 |
| FR-DON-10 | Giao dịch `confirmed` không sửa/xoá được | P1 | BR-D05 |
| FR-DON-11 | Ẩn danh: công khai hiển thị "Ẩn danh", hệ thống vẫn lưu người quyên góp | P1 | BR-D06 |
| FR-DON-12 | Nhà hảo tâm xem lịch sử quyên góp (tiền + hiện vật) của mình; Admin xem/lọc mọi giao dịch | P1 | S-D03, S-D05 |

#### 3.2.3. Quyên góp hiện vật – `FR-INK` (UC07)

| Mã | Yêu cầu | Ưu tiên | Nguồn |
|----|---------|---------|-------|
| FR-INK-01 | Nhà hảo tâm cam kết hiện vật thuộc danh sách chiến dịch cần: số lượng (số nguyên > 0), cách gửi, ngày dự kiến, ghi chú | P1 | UC07 |
| FR-INK-02 | Trạng thái `pledged → received → delivered`, thêm `cancelled` khi còn `pledged`; từ chối chuyển sai thứ tự | P1 | BR-D07 |
| FR-INK-03 | Admin xác nhận tiếp nhận kèm số lượng thực nhận; lưu cả số cam kết và số thực nhận | P1 | BR-D09 |
| FR-INK-04 | Admin xác nhận bàn giao bắt buộc kèm minh chứng (ảnh/biên bản) | P1 | BR-D10 |
| FR-INK-05 | Tiến độ hiện vật tách riêng "đã cam kết" và "đã nhận" (chỉ `received`, `delivered`) | P1 | BR-D08 |
| FR-INK-06 | Nhà hảo tâm huỷ cam kết khi còn `pledged`; Admin huỷ cam kết quá hạn kèm lý do | P2 | UC07-A1, A2 |

#### 3.2.4. Audit và phần chung – `FR-AUD`

| Mã | Yêu cầu | Ưu tiên | Nguồn |
|----|---------|---------|-------|
| FR-AUD-01 | Ghi audit log mọi thao tác Admin và mọi thay đổi trạng thái chiến dịch, giao dịch, hiện vật (và của module TV1) | P1 | BR-A01 |
| FR-AUD-02 | Bản ghi gồm: người thực hiện, hành động, loại + mã đối tượng, giá trị trước/sau, thời gian, IP | P1 | BR-A01 |
| FR-AUD-03 | Audit log chỉ thêm, không có API sửa/xoá | P1 | BR-A01 |
| FR-AUD-04 | Lỗi API trả theo một định dạng thống nhất (xem NFR-MAI-02) | P1 | B06 |
| FR-AUD-05 | API danh sách dùng chung tham số `page`, `page_size` (mặc định 20, tối đa 100) và trả tổng số bản ghi | P1 | B06 |
| FR-AUD-06 | Giao diện xem audit log | P3 | QĐ4 |

#### 3.2.5. Chatbot – `FR-CHAT` (UC08)

| Mã | Yêu cầu | Ưu tiên | Nguồn |
|----|---------|---------|-------|
| FR-CHAT-01 | Mọi người (kể cả khách) hỏi được chatbot qua widget và trang `/chat` | P1 | S-R01 |
| FR-CHAT-02 | Chatbot chỉ dùng kết quả tìm kiếm ngữ nghĩa trên dữ liệu công khai (gọi API E02 của TV1) | P1 | BR-R01 |
| FR-CHAT-03 | Mỗi câu trả lời kèm danh sách nguồn (tiêu đề + liên kết) | P1 | BR-R02 |
| FR-CHAT-04 | Không có nguồn phù hợp (điểm tương đồng dưới ngưỡng) → không gọi LLM, trả lời "chưa có thông tin" | P1 | BR-R02 |
| FR-CHAT-05 | Từ chối câu hỏi đòi thông tin riêng tư của người nhận hỗ trợ | P1 | BR-R03 |
| FR-CHAT-06 | Câu hỏi ≤ 500 ký tự; giới hạn 10 câu/phút mỗi người dùng/IP | P2 | BR-R05 |
| FR-CHAT-07 | Lịch sử hội thoại chỉ lưu tạm trên trình duyệt; server không lưu nội dung hội thoại | P1 | BR-R04 |
| FR-CHAT-08 | UI có trạng thái đang trả lời, thông báo lỗi và nút thử lại khi LLM lỗi/timeout | P1 | UC08-E3 |
| FR-CHAT-09 | Có bộ câu hỏi gợi ý và bộ tài liệu FAQ/quy trình công khai (E05) | P2 | E05 |

## 4. Yêu cầu phi chức năng

| Mã | Nhóm | Yêu cầu | Người |
|----|------|---------|-------|
| NFR-SEC-01 | Bảo mật | Mật khẩu băm (bcrypt/argon2); JWT có hạn | TV1 |
| NFR-SEC-02 | Bảo mật | Kiểm tra quyền ở backend cho mọi API Admin (không chỉ ẩn nút ở FE) | TV1 |
| NFR-SEC-03 | Bảo mật | File upload: giới hạn loại và dung lượng, không public minh chứng hồ sơ | TV1 |
| NFR-SEC-04 | Bảo mật | Callback thanh toán xác thực bằng chữ ký HMAC; khoá bí mật lấy từ biến môi trường | TV2 |
| NFR-SEC-05 | Bảo mật | Không đưa dữ liệu hồ sơ riêng tư vào kho vector, prompt LLM hay log | Cả hai |
| NFR-SEC-06 | Bảo mật | Không commit `.env`, khoá API; khoá LLM chỉ ở backend | Cả hai |
| NFR-DAT-01 | Toàn vẹn dữ liệu | Tiền lưu dạng số nguyên (BIGINT, VND), không dùng số thực | TV2 |
| NFR-DAT-02 | Toàn vẹn dữ liệu | Xác nhận giao dịch và cập nhật số đã nhận nằm trong cùng một transaction DB; ràng buộc UNIQUE cho `idempotency_key` | TV2 |
| NFR-DAT-03 | Toàn vẹn dữ liệu | Chuyển trạng thái kiểm tra ở backend theo bảng trạng thái hợp lệ | Cả hai |
| NFR-PER-01 | Hiệu năng | API danh sách/chi tiết phản hồi < 500 ms với 1.000 chiến dịch (môi trường demo) | TV2 |
| NFR-PER-02 | Hiệu năng | Chatbot trả lời < 10 giây; timeout LLM 20 giây | TV2 |
| NFR-USA-01 | Khả dụng | Giao diện responsive từ 360 px; tiếng Việt | Cả hai |
| NFR-USA-02 | Khả dụng | Mọi trạng thái (đang tải, rỗng, lỗi) đều có thông báo rõ ràng | Cả hai |
| NFR-MAI-01 | Bảo trì | Backend chia module theo cấu trúc trong `backend/README.md`; module chỉ gọi nhau qua service, không truy cập bảng của nhau trực tiếp | Cả hai |
| NFR-MAI-02 | Bảo trì | Lỗi API dạng `{"error": {"code": "...", "message": "...", "details": ...}}` với mã HTTP phù hợp | TV2 |
| NFR-MAI-03 | Bảo trì | Mỗi PR có test cho module liên quan; CI chạy test tự động | TV2 (CI) |
| NFR-DEP-01 | Triển khai | `docker compose up` chạy được toàn hệ thống (db + be + fe) | TV2 |
| NFR-DEP-02 | Triển khai | Có bản demo online và seed data | TV2 (F04), TV1 (F07) |

## 5. Ma trận truy vết (module TV2)

| Use Case | Yêu cầu | Tiêu chí nghiệm thu | Task |
|----------|---------|---------------------|------|
| UC05 | FR-CAM-01 → 10 | AC-C01, AC-C02, AC-C03 | C05, C06, C07, C08 |
| UC06 | FR-DON-01 → 12 | AC-D01, AC-D02, AC-D03, AC-D05 | D01, D03 |
| UC07 | FR-INK-01 → 06 | AC-D04, AC-D05 | D02, D03 |
| — | FR-AUD-01 → 06 | AC-A01 | B06 |
| UC08 | FR-CHAT-01 → 09 | AC-R01, AC-R02 | E03, E04, E05 |
