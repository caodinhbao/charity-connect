# Đặc tả Use Case (A03)

> **Trạng thái:** Bản nháp Ngày 2 (19/11/2026).
> Mục 2 (module TV2) đã viết. Mục 1 (module TV1) và sơ đồ Use Case tổng `docs/diagrams/use-case.drawio` do TV1 ghép (A03).
> Quy tắc nghiệp vụ (BR-…) và quyết định (QĐ…) tham chiếu [scope-mvp.md](scope-mvp.md).

## 0. Danh sách Use Case

| Mã | Use Case | Tác nhân chính | Module | Người viết |
|----|----------|----------------|--------|-----------|
| UC01 | Đăng nhập / Đăng ký | Khách | auth | TV1 |
| UC02 | Nộp hồ sơ hoàn cảnh | Người cần giúp đỡ | profiles | TV1 |
| UC03 | Xác minh hồ sơ | Admin | verification | TV1 |
| UC04 | Công khai thu chi | Admin | finance | TV1 |
| **UC05** | **Tạo và công khai chiến dịch** | Admin | campaigns | TV2 |
| **UC06** | **Quyên góp tiền** | Nhà hảo tâm | donations | TV2 |
| **UC07** | **Quyên góp hiện vật** | Nhà hảo tâm, Admin | donations | TV2 |
| **UC08** | **Hỏi chatbot** | Khách, Nhà hảo tâm | rag | TV2 |

### Quan hệ cho sơ đồ tổng (TV1 dùng để ghép)

| Tác nhân | Use Case | Quan hệ |
|----------|----------|---------|
| Admin | UC05 | association |
| Nhà hảo tâm | UC06, UC07 | association |
| Khách, Nhà hảo tâm, Người cần giúp đỡ | UC08 | association |
| Hệ thống thanh toán sandbox | UC06 | association (tác nhân phụ) |
| Dịch vụ LLM | UC08 | association (tác nhân phụ) |
| UC05 | UC03 (hồ sơ đã duyệt) | phụ thuộc dữ liệu — UC05 chỉ chọn hồ sơ `approved` |
| UC06, UC07 | UC01 | `<<include>>` (bắt buộc đăng nhập — QĐ1) |
| UC05, UC06, UC07 | Ghi audit log | `<<include>>` |
| UC08 | Tìm kiếm ngữ nghĩa (TV1, E02) | `<<include>>` |

---

## 1. Module TV1

> TV1 bổ sung UC01–UC04.

---

## 2. Module TV2

### UC05 – Tạo và công khai chiến dịch

| Mục | Nội dung |
|-----|----------|
| Tác nhân chính | Admin |
| Mục tiêu | Tạo chiến dịch gây quỹ từ hồ sơ đã xác minh và công khai cho mọi người xem |
| Tiền điều kiện | Admin đã đăng nhập; có ít nhất 1 hồ sơ `approved` chưa có chiến dịch đang mở |
| Hậu điều kiện (thành công) | Chiến dịch ở trạng thái `published`, xuất hiện ở danh sách và trang chủ; có audit log |
| Quy tắc | BR-C01 → BR-C09, QĐ3a, QĐ3b |
| Màn hình | S-C04, S-C05, S-C06 |

**Luồng chính**

1. Admin mở *Admin – Danh sách chiến dịch* và chọn "Tạo chiến dịch".
2. Hệ thống hiển thị danh sách hồ sơ `approved` chưa có chiến dịch đang mở.
3. Admin chọn một hồ sơ.
4. Hệ thống hiển thị form, điền sẵn thông tin **công khai** của hồ sơ (không gồm CCCD, SĐT, địa chỉ chi tiết, minh chứng).
5. Admin nhập tiêu đề, mô tả, mục tiêu tiền, danh sách hiện vật cần (tên, đơn vị, số lượng), ngày bắt đầu/kết thúc, ảnh bìa và chọn "Lưu nháp".
6. Hệ thống kiểm tra dữ liệu, lưu chiến dịch trạng thái `draft`, ghi audit log.
7. Admin xem lại và chọn "Công khai".
8. Hệ thống xác nhận, chuyển trạng thái `published`, ghi audit log.
9. Chiến dịch xuất hiện ở danh sách chiến dịch công khai.

**Luồng thay thế**

- **A1 – Sửa nháp** (sau bước 6): Admin sửa chiến dịch `draft` bao nhiêu lần cũng được, mỗi lần lưu ghi audit log.
- **A2 – Đóng sớm** (sau khi `published`): Admin chọn "Đóng chiến dịch", nhập lý do → hệ thống chuyển `closed`, ghi audit log. Chiến dịch vẫn xem được nhưng không nhận quyên góp.
- **A3 – Hết hạn** (tự động): Khi quá `end_date`, hệ thống coi chiến dịch là `closed` (QĐ3a).

**Ngoại lệ**

- **E1 – Không có hồ sơ hợp lệ** (bước 2): Hiển thị "Chưa có hồ sơ đã duyệt", kết thúc.
- **E2 – Hồ sơ không còn hợp lệ** (bước 6/8): Hồ sơ bị chuyển khỏi `approved` hoặc đã có chiến dịch mở khác → báo lỗi, không lưu.
- **E3 – Dữ liệu không hợp lệ** (bước 6): Thiếu tiêu đề, mục tiêu ≤ 0, `end_date` ≤ `start_date` hoặc đã qua → báo lỗi tại trường tương ứng.
- **E4 – Không có quyền** (mọi bước): Người dùng không phải Admin → 403.

---

### UC06 – Quyên góp tiền

| Mục | Nội dung |
|-----|----------|
| Tác nhân chính | Nhà hảo tâm |
| Tác nhân phụ | Hệ thống thanh toán sandbox (giả lập — QĐ2) |
| Mục tiêu | Ủng hộ tiền cho một chiến dịch và thấy kết quả rõ ràng |
| Tiền điều kiện | Đã đăng nhập (QĐ1); chiến dịch `published`, chưa quá `end_date` |
| Hậu điều kiện (thành công) | Giao dịch `confirmed`; số "đã nhận" của chiến dịch tăng đúng số tiền; có trong lịch sử của nhà hảo tâm; có audit log |
| Hậu điều kiện (thất bại) | Giao dịch `failed`; số "đã nhận" không đổi |
| Quy tắc | BR-D01 → BR-D06, BR-D11, BR-D12, BR-C06 |
| Màn hình | S-C03, S-D01, S-D02, S-D03 |

**Luồng chính**

1. Nhà hảo tâm mở chi tiết chiến dịch và chọn "Quyên góp tiền".
2. Hệ thống hiển thị form: mức gợi ý, ô nhập số tiền, lời nhắn, tuỳ chọn ẩn danh.
3. Nhà hảo tâm nhập thông tin và chọn "Thanh toán".
4. Hệ thống kiểm tra dữ liệu, tạo giao dịch `pending` gắn `idempotency_key` do client sinh, rồi chuyển sang trang thanh toán sandbox.
5. Nhà hảo tâm xác nhận thanh toán trên sandbox.
6. Sandbox gọi callback về backend báo kết quả thành công.
7. Hệ thống kiểm tra callback hợp lệ, chuyển giao dịch `confirmed`, cập nhật số "đã nhận", ghi audit log.
8. Hệ thống hiển thị trang *Kết quả thanh toán*: thành công.

**Luồng thay thế**

- **A1 – Đang chờ** (bước 8): Callback chưa về → trang kết quả hiển thị "Đang xử lý" và tự kiểm tra lại trạng thái định kỳ.
- **A2 – Chưa đăng nhập** (bước 1): Chuyển sang UC01, đăng nhập xong quay lại form quyên góp.

**Ngoại lệ**

- **E1 – Thanh toán thất bại** (bước 6): Sandbox báo thất bại → giao dịch `failed`, không cộng tiền; trang kết quả hiển thị "Thất bại" + nút thử lại (tạo giao dịch mới với key mới).
- **E2 – Gửi trùng yêu cầu** (bước 4): Cùng `idempotency_key` → trả về giao dịch đã có, không tạo mới.
- **E3 – Callback trùng** (bước 7): Giao dịch đã `confirmed`/`failed` → bỏ qua, không cộng tiền lần hai.
- **E4 – Callback không hợp lệ** (bước 7): Sai chữ ký hoặc sai số tiền → từ chối, giữ `pending`, ghi log cảnh báo.
- **E5 – Dữ liệu không hợp lệ** (bước 4): Số tiền < 10.000 đ hoặc không phải số nguyên → báo lỗi.
- **E6 – Chiến dịch không còn nhận** (bước 4): Chiến dịch `closed`/hết hạn → báo lỗi, không tạo giao dịch.

---

### UC07 – Quyên góp hiện vật

| Mục | Nội dung |
|-----|----------|
| Tác nhân chính | Nhà hảo tâm (cam kết), Admin (tiếp nhận, bàn giao) |
| Mục tiêu | Ghi nhận và theo dõi hiện vật từ lúc cam kết đến khi trao cho người nhận |
| Tiền điều kiện | Đã đăng nhập; chiến dịch `published` có danh sách hiện vật cần |
| Hậu điều kiện (thành công) | Hiện vật ở trạng thái `delivered`, có minh chứng bàn giao; tiến độ hiện vật cập nhật; có audit log |
| Quy tắc | BR-D07 → BR-D10, BR-D11 |
| Màn hình | S-C03, S-D06, S-D07, S-D03 |

**Luồng chính**

1. Nhà hảo tâm mở chi tiết chiến dịch và chọn "Quyên góp hiện vật".
2. Hệ thống hiển thị danh sách hiện vật cần, kèm số đã cam kết / đã nhận / còn thiếu.
3. Nhà hảo tâm chọn món, nhập số lượng, cách gửi, ngày dự kiến, ghi chú và chọn "Cam kết".
4. Hệ thống lưu cam kết trạng thái `pledged`, cập nhật số "đã cam kết", hiển thị hướng dẫn gửi hàng.
5. Khi nhận được hàng, Admin mở *Admin – Quản lý hiện vật*, chọn cam kết, nhập số lượng thực nhận và chọn "Đã tiếp nhận".
6. Hệ thống chuyển `received`, cập nhật số "đã nhận", ghi audit log.
7. Sau khi trao cho người nhận, Admin tải lên ảnh/biên bản bàn giao và chọn "Đã bàn giao".
8. Hệ thống chuyển `delivered`, ghi audit log.
9. Nhà hảo tâm thấy trạng thái mới trong *Lịch sử quyên góp*.

**Luồng thay thế**

- **A1 – Nhà hảo tâm huỷ** (khi còn `pledged`): Chọn "Huỷ cam kết" → `cancelled`, trừ số "đã cam kết".
- **A2 – Admin huỷ quá hạn** (khi còn `pledged`, quá ngày dự kiến): Admin huỷ kèm lý do → `cancelled`, ghi audit log.
- **A3 – Nhận khác số cam kết** (bước 5): Lưu cả số cam kết và số thực nhận (BR-D09).

**Ngoại lệ**

- **E1 – Số lượng không hợp lệ** (bước 3): ≤ 0 hoặc không phải số nguyên → báo lỗi.
- **E2 – Sai thứ tự trạng thái** (bước 5/7): Ví dụ bàn giao khi chưa tiếp nhận, huỷ khi đã `received` → từ chối.
- **E3 – Thiếu minh chứng** (bước 7): Không có ảnh/biên bản → không cho chuyển `delivered`.
- **E4 – Chiến dịch không còn nhận** (bước 3): Chiến dịch `closed` → không tạo cam kết mới (cam kết cũ vẫn xử lý tiếp được).
- **E5 – Không có quyền** (bước 5–8): Người không phải Admin → 403.

---

### UC08 – Hỏi chatbot

| Mục | Nội dung |
|-----|----------|
| Tác nhân chính | Khách, Nhà hảo tâm, Người cần giúp đỡ |
| Tác nhân phụ | Dịch vụ LLM |
| Mục tiêu | Nhận câu trả lời đúng, có dẫn nguồn về quy trình, chiến dịch, thu chi công khai |
| Tiền điều kiện | Dữ liệu công khai đã được ingest (TV1 – E01) |
| Hậu điều kiện | Người dùng nhận câu trả lời kèm nguồn, hoặc thông báo không có thông tin |
| Quy tắc | BR-R01 → BR-R05 |
| Màn hình | S-R01 |

**Luồng chính**

1. Người dùng mở khung chatbot (widget hoặc trang `/chat`).
2. Hệ thống hiển thị lời chào và câu hỏi gợi ý.
3. Người dùng nhập câu hỏi và gửi.
4. Hệ thống kiểm tra độ dài và giới hạn lượt hỏi, hiển thị trạng thái "đang trả lời".
5. Hệ thống gọi tìm kiếm ngữ nghĩa (E02) trên dữ liệu **công khai**, lấy các đoạn liên quan nhất.
6. Hệ thống gửi câu hỏi + các đoạn tìm được cho LLM, yêu cầu chỉ trả lời dựa trên ngữ cảnh.
7. Hệ thống hiển thị câu trả lời kèm danh sách nguồn (tiêu đề + liên kết).
8. Câu hỏi và câu trả lời được giữ trong lịch sử tạm của phiên trên trình duyệt.

**Ngoại lệ**

- **E1 – Không tìm thấy nguồn phù hợp** (bước 5): Không gọi LLM; trả lời "Hiện chưa có thông tin về vấn đề này" + gợi ý liên hệ Admin.
- **E2 – Hỏi thông tin riêng tư** (bước 3–7): Ví dụ hỏi SĐT, địa chỉ của người nhận hỗ trợ → từ chối lịch sự; dữ liệu riêng tư không bao giờ nằm trong kết quả tìm kiếm.
- **E3 – Lỗi/timeout LLM** (bước 6): Hiển thị "Chatbot tạm thời gián đoạn, vui lòng thử lại" + nút thử lại.
- **E4 – Vượt giới hạn** (bước 4): Câu hỏi quá dài hoặc hỏi quá nhiều lần/phút → báo lỗi, không gọi LLM.
