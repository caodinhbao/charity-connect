# Phạm vi MVP – CharityConnect (A01)

> **Trạng thái:** Bản nháp đã gộp phần TV1 (PR #2) và TV2 (PR #1).
> Mục 3: module TV2 · Mục 4: module TV1 · Quyết định của TV2 ở mục 7, chờ TV1 xác nhận.

## 1. Tác nhân

| Tác nhân | Mô tả | Liên quan module TV2 |
|----------|-------|----------------------|
| Khách (chưa đăng nhập) | Xem trang chủ, chiến dịch công khai, hỏi chatbot (không quyên góp được) | Xem chiến dịch, chatbot |
| Nhà hảo tâm | Người dùng đã đăng nhập, quyên góp tiền/hiện vật | Quyên góp, lịch sử quyên góp |
| Người cần giúp đỡ | Gửi hồ sơ hoàn cảnh (TV1) | Thấy chiến dịch của mình sau khi được công khai |
| Admin | Xác minh hồ sơ, quản lý chiến dịch, giao dịch, hiện vật | Tạo/công khai/đóng chiến dịch, tiếp nhận & bàn giao hiện vật |
| Hệ thống thanh toán sandbox | Bên ngoài, trả kết quả giao dịch qua callback | Xác nhận/thất bại giao dịch |
| Dịch vụ LLM | Bên ngoài, sinh câu trả lời từ ngữ cảnh RAG | Chatbot |

## 2. Chức năng MVP (F01–F08)

| Mã | Chức năng | Module | Người |
|----|-----------|--------|-------|
| F01 | Đăng ký, đăng nhập, phân quyền | auth | TV1 |
| F02 | Gửi và theo dõi hồ sơ hoàn cảnh | profiles | TV1 |
| F03 | Admin xác minh hồ sơ | verification | TV1 |
| F04 | Tạo, công khai, xem chiến dịch | campaigns | TV2 |
| F05 | Quyên góp tiền qua sandbox | donations | TV2 |
| F06 | Quyên góp hiện vật | donations | TV2 |
| F07 | Công khai thu chi | finance | TV1 |
| F08 | Chatbot RAG có trích dẫn | rag | TV1 (dữ liệu) + TV2 (hội thoại) |

> F01–F08: TV1 (PR #2) và TV2 (PR #1) đề xuất trùng nhau → coi như đã thống nhất.

---

## 3. Màn hình và nghiệp vụ – Module TV2

### 3.1. `campaigns` – Chiến dịch (F04)

**Màn hình**

| Mã | Màn hình | Vai trò | Nội dung chính | Task |
|----|----------|---------|----------------|------|
| S-C01 | Trang chủ | Mọi người | Banner, số liệu tổng (tiền đã xác nhận, số chiến dịch), chiến dịch nổi bật, lối vào chatbot | C08 |
| S-C02 | Danh sách chiến dịch | Mọi người | Tìm theo tên, lọc theo danh mục/khu vực/trạng thái, sắp xếp (mới nhất, sắp hết hạn, gần đạt mục tiêu), phân trang | C06 |
| S-C03 | Chi tiết chiến dịch | Mọi người | Mô tả, ảnh, mục tiêu – đã nhận (chỉ tiền **đã xác nhận**), thanh tiến độ, hạn chót, danh sách hiện vật cần, nút quyên góp, link sang trang thu chi công khai (TV1) | C06 |
| S-C04 | Admin – Danh sách chiến dịch | Admin | Bảng chiến dịch mọi trạng thái, lọc, thao tác nhanh | C07 |
| S-C05 | Admin – Tạo/Sửa chiến dịch | Admin | Chọn hồ sơ **đã duyệt**, nhập tiêu đề, mô tả công khai (đã ẩn thông tin riêng tư), mục tiêu tiền, danh sách hiện vật cần, ngày bắt đầu/kết thúc, ảnh bìa | C07 |
| S-C06 | Admin – Công khai/Đóng chiến dịch | Admin | Xác nhận công khai, đóng chiến dịch (kèm lý do) | C07 |

**Nghiệp vụ & quy tắc**

- BR-C01: Chiến dịch **chỉ được tạo từ hồ sơ có trạng thái `approved`** (phụ thuộc TV1 – C03). Một hồ sơ chỉ có tối đa 1 chiến dịch đang mở.
- BR-C02: Trạng thái: `draft → published → closed`. Không quay lại `draft` sau khi đã `published`.
- BR-C03: Khách/nhà hảo tâm chỉ thấy chiến dịch `published` và `closed`; `draft` chỉ Admin thấy.
- BR-C04: Chiến dịch `closed` vẫn xem được nhưng **không nhận quyên góp mới**.
- BR-C05: Mô tả công khai không được chứa dữ liệu riêng tư của hồ sơ (CCCD, SĐT, địa chỉ chi tiết, giấy tờ minh chứng).
- BR-C06: "Đã nhận" = tổng giao dịch `confirmed`; không tính `pending`/`failed`.
- BR-C07: Mọi thao tác tạo/công khai/đóng ghi audit log.
- BR-C08: Quá `end_date` thì chiến dịch tự coi là `closed`; Admin có thể đóng sớm kèm lý do (QĐ3a).
- BR-C09: Đạt mục tiêu vẫn nhận tiếp, thanh tiến độ hiển thị >100% (QĐ3b).

### 3.2. `donations` – Quyên góp tiền (F05)

**Màn hình**

| Mã | Màn hình | Vai trò | Nội dung chính | Task |
|----|----------|---------|----------------|------|
| S-D01 | Form quyên góp tiền | Nhà hảo tâm | Chọn mức tiền gợi ý/nhập số, lời nhắn, tuỳ chọn ẩn danh, nút thanh toán sandbox | D03 |
| S-D02 | Kết quả thanh toán | Nhà hảo tâm | 3 trạng thái rõ ràng: đang xử lý / thành công / thất bại (thử lại) | D03 |
| S-D03 | Lịch sử quyên góp của tôi | Nhà hảo tâm | Danh sách tiền + hiện vật, trạng thái, thời gian, chiến dịch | D03 |
| S-D04 | Danh sách người ủng hộ (trong S-C03) | Mọi người | Tên (hoặc "Ẩn danh"), số tiền, thời gian – chỉ giao dịch `confirmed` | C06/D03 |
| S-D05 | Admin – Danh sách giao dịch | Admin | Lọc theo chiến dịch/trạng thái, xem chi tiết giao dịch | D03 |

**Nghiệp vụ & quy tắc**

- BR-D01: Trạng thái giao dịch: `pending → confirmed | failed`. Chỉ callback hợp lệ từ sandbox mới chuyển trạng thái.
- BR-D02: **Idempotency**: mỗi yêu cầu tạo giao dịch có `idempotency_key`; gửi lại cùng key trả về giao dịch cũ, không tạo mới. Callback trùng không cộng tiền lần hai.
- BR-D03: Số tiền > 0, có mức tối thiểu (đề xuất 10.000 đ), đơn vị VND, lưu dạng số nguyên.
- BR-D04: Chỉ quyên góp vào chiến dịch `published`.
- BR-D05: Giao dịch đã `confirmed` **không sửa/xoá**; mọi thay đổi trạng thái ghi audit log.
- BR-D06: Ẩn danh chỉ ẩn trên giao diện công khai; hệ thống vẫn lưu người quyên góp.
- BR-D11: **Bắt buộc đăng nhập** để quyên góp (QĐ1).
- BR-D12: Dùng **sandbox giả lập tự viết**; có thể thay VNPay sandbox sau (QĐ2).

### 3.3. `donations` – Quyên góp hiện vật (F06)

**Màn hình**

| Mã | Màn hình | Vai trò | Nội dung chính | Task |
|----|----------|---------|----------------|------|
| S-D06 | Form cam kết hiện vật | Nhà hảo tâm | Chọn món trong danh sách chiến dịch cần, số lượng, cách gửi (mang đến / gửi bưu điện), ngày dự kiến, ghi chú | D03 |
| S-D07 | Admin – Quản lý hiện vật | Admin | Danh sách cam kết theo chiến dịch; xác nhận **đã tiếp nhận** (số lượng thực nhận); xác nhận **đã bàn giao** (ảnh/biên bản) | D03 |

**Nghiệp vụ & quy tắc**

- BR-D07: Trạng thái: `pledged → received → delivered`; có thêm `cancelled` (nhà hảo tâm huỷ khi còn `pledged`, hoặc Admin huỷ khi quá hạn).
- BR-D08: Tiến độ hiện vật trên chiến dịch **phân biệt rõ** "đã cam kết" và "đã nhận"; chỉ `received`/`delivered` tính là đã nhận.
- BR-D09: Số lượng thực nhận có thể khác số cam kết; lưu cả hai.
- BR-D10: Chuyển `delivered` cần minh chứng bàn giao; ghi audit log.

### 3.4. `audit` + phần chung backend

- BR-A01: Ghi audit log cho thao tác Admin và thay đổi trạng thái (ai, làm gì, đối tượng nào, giá trị trước/sau, thời gian). Log **chỉ thêm, không sửa/xoá**.
- Quy ước chung: định dạng lỗi thống nhất, phân trang `page`/`page_size`, dùng lại được cho mọi module (B06).
- Không làm màn hình xem audit log trong MVP, chỉ ghi DB (QĐ4).

### 3.5. `rag` – Chatbot (F08, phần hội thoại)

**Màn hình**

| Mã | Màn hình | Vai trò | Nội dung chính | Task |
|----|----------|---------|----------------|------|
| S-R01 | Khung chatbot (widget nổi + trang `/chat`) | Mọi người | Ô nhập câu hỏi, câu hỏi gợi ý, trạng thái đang trả lời, báo lỗi, danh sách **nguồn tham khảo** có link | E04 |

**Nghiệp vụ & quy tắc**

- BR-R01: Chatbot chỉ trả lời dựa trên **dữ liệu công khai** (FAQ, quy trình, chiến dịch đã công khai, báo cáo thu chi) lấy từ API semantic search của TV1 (E02).
- BR-R02: Mỗi câu trả lời kèm trích dẫn nguồn; **không tìm được nguồn phù hợp thì nói rõ là không biết** và gợi ý liên hệ Admin, không bịa.
- BR-R03: Không bao giờ trả về thông tin hồ sơ riêng tư, kể cả khi người dùng hỏi trực tiếp.
- BR-R04: Lịch sử hội thoại chỉ lưu tạm phía trình duyệt (phiên hiện tại); không lưu lâu dài trên server.
- BR-R05: Giới hạn độ dài câu hỏi và số lượt hỏi/phút để tránh lạm dụng và tốn phí LLM.

---

## 4. Màn hình và nghiệp vụ – Module TV1

> Nội dung do TV1 viết (PR #2), giữ nguyên ý.

### 4.1. Màn hình

| STT | Màn hình | Nghiệp vụ |
|-----|----------|-----------|
| 1 | Đăng ký | Tạo tài khoản, kiểm tra dữ liệu |
| 2 | Đăng nhập | Xác thực và truy cập theo quyền |
| 3 | Tạo hồ sơ | Nhập thông tin hoàn cảnh cần hỗ trợ |
| 4 | Minh chứng | Upload file theo quy định |
| 5 | Hồ sơ của tôi | Xem hồ sơ, trạng thái và bổ sung thông tin |
| 6 | Admin - Danh sách hồ sơ | Xem các hồ sơ cần xác minh |
| 7 | Admin - Chi tiết xác minh | Duyệt, yêu cầu bổ sung, từ chối có lý do |
| 8 | Tài chính công khai | Xem tổng thu, tổng chi và chứng từ công khai |
| 9 | Admin - Quản lý chi tiêu | Ghi nhận khoản chi và minh chứng |

### 4.2. Quy tắc nghiệp vụ

**Xác thực**
- Người chưa đăng nhập không được sử dụng chức năng riêng tư.
- Người dùng thường không được gọi API dành cho Admin.
- Kiểm tra phân quyền tại Backend, không chỉ tại giao diện.

**Hồ sơ**
- Người dùng chỉ được xem/sửa hồ sơ của chính mình.
- File minh chứng phải được kiểm tra quyền truy cập.
- Trạng thái: `draft`, `submitted`, `need_more_info`, `approved`, `rejected`.

**Xác minh**
- Chỉ Admin được duyệt hoặc từ chối hồ sơ.
- Khi từ chối hoặc yêu cầu bổ sung phải ghi lý do.
- Thao tác xác minh quan trọng phải có audit log.

**Tài chính**
- Chỉ cộng các khoản quyên góp đã xác nhận.
- Các khoản chi phải có thông tin kiểm tra được.
- Không sửa/xóa tùy tiện lịch sử tài chính.
- Dữ liệu công khai không được lộ thông tin riêng tư.

### 4.3. Tiêu chí nghiệm thu – Module TV1

- Người dùng đăng ký, đăng nhập được.
- Người cần hỗ trợ nộp và theo dõi hồ sơ được.
- Không truy cập được hồ sơ riêng của người khác.
- Admin có thể xác minh hồ sơ và lưu lý do.
- Báo cáo thu chi kiểm tra được nguồn dữ liệu.
- Hệ thống chạy được bản demo.

> Các tiêu chí khác của TV1 (hồ sơ hợp lệ mới tạo chiến dịch, pending không tính tổng thu, trạng thái hiện vật, chatbot dẫn nguồn) đã có ở mục 6 (AC-C01, AC-D02, AC-D04, AC-R01/R02).

---

## 5. Chức năng KHÔNG làm trong MVP

| Chức năng | Lý do |
|-----------|-------|
| Ứng dụng mobile | Ngoài phạm vi; web responsive là đủ |
| Microservices | Dùng Modular Monolith |
| AI tự xác minh / tự duyệt hồ sơ thay Admin | Admin xác minh thủ công |
| Hệ thống gợi ý nâng cao | Không thuộc luồng chính (TV1 đề xuất) |
| Cổng thanh toán thật, hoàn tiền, quyên góp định kỳ | Chỉ sandbox, giao dịch một lần |
| Ví điện tử / số dư nội bộ | Phức tạp, không cần cho luồng chính |
| Vận chuyển hiện vật, tích hợp đơn vị giao hàng | Admin cập nhật trạng thái thủ công |
| Bình luận, chia sẻ mạng xã hội, gamification | Không thuộc luồng chính |
| Chatbot lưu lịch sử lâu dài, hỏi về hồ sơ riêng | Rủi ro riêng tư |
| Đa ngôn ngữ | Chỉ tiếng Việt |
| Giao diện xem audit log | Để sau (QĐ4) |

## 6. Tiêu chí nghiệm thu – Module TV2

| Mã | Tiêu chí |
|----|----------|
| AC-C01 | Admin tạo được chiến dịch **chỉ** từ hồ sơ đã duyệt; hồ sơ chưa duyệt bị từ chối |
| AC-C02 | Khách không thấy chiến dịch `draft`; chiến dịch `closed` không nhận quyên góp |
| AC-C03 | Danh sách chiến dịch lọc, tìm kiếm, phân trang đúng; trang chủ hiển thị tốt trên mobile |
| AC-D01 | Thanh toán sandbox thành công → tiến độ chiến dịch tăng đúng số tiền |
| AC-D02 | Giao dịch `pending`/`failed` **không** được cộng vào số đã nhận |
| AC-D03 | Gửi lại cùng `idempotency_key` hoặc callback trùng **không** tạo/cộng tiền hai lần |
| AC-D04 | Hiện vật đi đủ `pledged → received → delivered`, giao diện phân biệt "đã cam kết" và "đã nhận" |
| AC-D05 | Nhà hảo tâm xem được lịch sử quyên góp của mình với trạng thái đúng |
| AC-A01 | Mọi thao tác Admin trên chiến dịch, giao dịch, hiện vật có bản ghi audit log |
| AC-R01 | Chatbot trả lời câu hỏi FAQ có kèm nguồn; câu hỏi ngoài dữ liệu → trả lời "không có thông tin" |
| AC-R02 | Hỏi thông tin riêng tư của người nhận hỗ trợ → chatbot từ chối |

## 7. Quyết định đã chốt

> TV2 đã chốt ngày 18/11/2026 — **chờ TV1 xác nhận** trong PR.

| # | Câu hỏi | Quyết định | Lý do |
|---|---------|-----------|-------|
| QĐ1 | Quyên góp tiền có bắt buộc đăng nhập? (3.2) | **Có** – phải đăng nhập mới quyên góp tiền/hiện vật | Có lịch sử quyên góp, giao dịch gắn với người dùng (audit, đối soát), không phải làm luồng khách |
| QĐ2 | Dùng sandbox thanh toán nào? (3.2) | **Tự viết sandbox giả lập** (trang thanh toán giả với nút Thành công/Thất bại, gọi callback về backend) | Không phụ thuộc bên ngoài, demo ổn định, dễ test callback trùng/chậm; tuần 9 có thể thay bằng VNPay sandbox nếu còn thời gian |
| QĐ3a | Chiến dịch có tự đóng khi hết hạn? (3.1) | **Có** – quá `end_date` coi là `closed` (kiểm tra khi đọc/khi quyên góp, không cần cron); Admin vẫn đóng sớm được kèm lý do | Đơn giản, không cần tác vụ định kỳ |
| QĐ3b | Có nhận tiếp khi vượt mục tiêu? (3.1) | **Có** – thanh tiến độ hiển thị >100% | Không chặn người ủng hộ; tiền dư vẫn công khai trong thu chi |
| QĐ4 | Có UI xem audit log trong MVP? (3.4) | **Không** – backend vẫn ghi đầy đủ, UI để sau | Bớt 1 màn hình; vẫn đạt AC-A01 (demo xem trực tiếp bảng `audit_logs`) |
| QĐ5 | Tên bảng hồ sơ | **`beneficiary_profiles`**; `campaigns.profile_id` → `beneficiary_profiles.id` | Khớp kế hoạch tuần 1 của TV1 |

**Còn mở (theo mục 9 bản TV1):** xác nhận vai trò và quyền tương ứng; TV1 xác nhận QĐ1–QĐ5; TV2 đã review phần TV1 khi gộp (không có điểm mâu thuẫn).
