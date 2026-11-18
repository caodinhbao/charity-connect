# Phạm vi MVP – CharityConnect (A01)

> **Trạng thái:** Bản nháp Ngày 1 (18/11/2026).
> Phần **TV2** (campaigns, donations, audit, chatbot) đã điền. Phần **TV1** (auth, profiles, verification, finance, rag dữ liệu) chờ TV1 bổ sung.
> Chốt bản cuối trong buổi kick-off; các mục ghi ❓ cần cả hai thống nhất.

## 1. Tác nhân

| Tác nhân | Mô tả | Liên quan module TV2 |
|----------|-------|----------------------|
| Khách (chưa đăng nhập) | Xem trang chủ, chiến dịch công khai, hỏi chatbot | Xem chiến dịch, chatbot |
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

> ❓ Danh sách F01–F08 trên là đề xuất của TV2 để khớp backlog; TV1 xác nhận hoặc chỉnh.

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
- ❓ Tự động đóng khi hết hạn hay Admin đóng tay? (đề xuất: tự động đóng khi quá `end_date`, Admin có thể đóng sớm).
- ❓ Khi đã đạt mục tiêu có nhận tiếp không? (đề xuất: vẫn nhận, hiển thị >100%).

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
- ❓ Khách chưa đăng nhập có được quyên góp tiền không? (đề xuất: **bắt buộc đăng nhập** để đơn giản và có lịch sử).
- ❓ Chọn sandbox nào (VNPay sandbox / Stripe test / sandbox giả lập tự viết)? (đề xuất: giả lập tự viết trước, tích hợp sandbox thật nếu còn thời gian).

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
- ❓ Có cần màn hình Admin xem audit log trong MVP không? (đề xuất: **không**, chỉ ghi DB; để sau).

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

> TV1 bổ sung: auth (đăng nhập/đăng ký), profiles (form hồ sơ, trạng thái), verification (Admin duyệt hồ sơ), finance (thu chi công khai, Admin khoản chi), rag dữ liệu (ingestion, search).

---

## 5. Chức năng KHÔNG làm trong MVP

| Chức năng | Lý do |
|-----------|-------|
| Ứng dụng mobile | Ngoài phạm vi; web responsive là đủ |
| Microservices | Dùng Modular Monolith |
| AI tự xác minh hồ sơ | Admin xác minh thủ công |
| Cổng thanh toán thật, hoàn tiền, quyên góp định kỳ | Chỉ sandbox, giao dịch một lần |
| Ví điện tử / số dư nội bộ | Phức tạp, không cần cho luồng chính |
| Vận chuyển hiện vật, tích hợp đơn vị giao hàng | Admin cập nhật trạng thái thủ công |
| Bình luận, chia sẻ mạng xã hội, gamification | Không thuộc luồng chính |
| Chatbot lưu lịch sử lâu dài, hỏi về hồ sơ riêng | Rủi ro riêng tư |
| Đa ngôn ngữ | Chỉ tiếng Việt |
| Giao diện xem audit log | ❓ Để sau (xem 3.4) |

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

## 7. Câu hỏi cần chốt trong buổi kick-off

1. Danh sách F01–F08 (mục 2).
2. Quyên góp tiền có bắt buộc đăng nhập không? (3.2)
3. Chọn sandbox thanh toán nào? (3.2)
4. Chiến dịch tự đóng khi hết hạn? Nhận tiếp khi vượt mục tiêu? (3.1)
5. Có làm UI xem audit log trong MVP không? (3.4)
6. Bảng dùng chung: `campaigns.profile_id` tham chiếu bảng hồ sơ của TV1 – thống nhất tên bảng `beneficiary_profiles`.
