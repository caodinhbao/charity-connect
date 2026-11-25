# A03 - USE CASE THÀNH VIÊN 1
## Dự án CharityConnect

Trạng thái: Bản nháp, chờ review
Người phụ trách: Thiên - TV1

---

## UC01 - Đăng nhập hệ thống

**Tác nhân:** Người dùng đã đăng ký, Admin.

**Mục tiêu:** Xác thực tài khoản và truy cập hệ thống
theo đúng quyền.

**Tiền điều kiện:**
- Người dùng đã có tài khoản hợp lệ.

**Luồng chính:**
1. Người dùng mở trang đăng nhập.
2. Hệ thống hiển thị biểu mẫu đăng nhập.
3. Người dùng nhập thông tin đăng nhập.
4. Hệ thống kiểm tra dữ liệu đầu vào.
5. Backend xác thực thông tin tài khoản.
6. Hệ thống tạo phiên đăng nhập hợp lệ.
7. Người dùng được chuyển đến khu vực phù hợp.

**Luồng ngoại lệ:**
- Thông tin không hợp lệ: Hiển thị lỗi.
- Sai thông tin xác thực: Từ chối đăng nhập.
- Tài khoản bị vô hiệu hóa: Không cho truy cập.
- Backend không phản hồi: Thông báo lỗi phù hợp.

**Hậu điều kiện:**
- Người dùng đăng nhập thành công.
- Quyền truy cập được kiểm tra tại Backend.

---

## UC02 - Nộp hồ sơ cần hỗ trợ

**Tác nhân:** Người cần hỗ trợ.

**Mục tiêu:** Gửi hồ sơ hoàn cảnh để Admin xác minh.

**Tiền điều kiện:**
- Người dùng đã đăng nhập.
- Có quyền tạo hồ sơ của chính mình.

**Luồng chính:**
1. Người dùng chọn chức năng tạo hồ sơ.
2. Hệ thống hiển thị biểu mẫu.
3. Người dùng nhập thông tin hoàn cảnh.
4. Người dùng tải lên minh chứng cần thiết.
5. Hệ thống kiểm tra dữ liệu và file.
6. Người dùng gửi hồ sơ.
7. Backend lưu hồ sơ với trạng thái submitted.
8. Hệ thống thông báo gửi thành công.

**Luồng ngoại lệ:**
- Thiếu thông tin bắt buộc: Yêu cầu bổ sung.
- File không hợp lệ: Từ chối file và nêu lý do.
- Chưa đăng nhập: Yêu cầu đăng nhập.
- Không đủ quyền: Từ chối thao tác.
- Lỗi lưu dữ liệu: Thông báo và không xác nhận gửi.

**Hậu điều kiện:**
- Hồ sơ được lưu thành công.
- Người dùng xem được trạng thái hồ sơ của mình.

---

## UC03 - Admin xác minh hồ sơ

**Tác nhân:** Admin.

**Mục tiêu:** Kiểm tra và đưa ra quyết định
về hồ sơ cần hỗ trợ.

**Tiền điều kiện:**
- Admin đã đăng nhập.
- Hồ sơ tồn tại và đang chờ xác minh.

**Luồng chính:**
1. Admin mở danh sách hồ sơ chờ xử lý.
2. Admin chọn một hồ sơ.
3. Hệ thống hiển thị nội dung và minh chứng.
4. Admin kiểm tra thông tin hồ sơ.
5. Admin lựa chọn quyết định xác minh.
6. Backend kiểm tra quyền Admin.
7. Hệ thống cập nhật trạng thái hồ sơ.
8. Hệ thống ghi audit log cho quyết định.
9. Người nộp có thể xem trạng thái mới.

**Luồng thay thế:**
- Yêu cầu bổ sung: Chuyển sang need_more_info.
- Từ chối: Chuyển sang rejected và ghi lý do.
- Phê duyệt: Chuyển sang approved.

**Luồng ngoại lệ:**
- Không có quyền Admin: Trả lỗi 403.
- Hồ sơ đã thay đổi trạng thái: Yêu cầu tải lại.
- Thiếu lý do khi từ chối: Không cho lưu.
- Lỗi ghi nhận quyết định: Báo thất bại.

**Hậu điều kiện:**
- Quyết định được lưu.
- Lịch sử xác minh được ghi nhận.

---

## UC04 - Xem thông tin thu chi công khai

**Tác nhân:** Khách, Nhà hảo tâm.

**Mục tiêu:** Kiểm tra số liệu thu chi công khai
của các chiến dịch từ thiện.

**Tiền điều kiện:**
- Hệ thống có dữ liệu chiến dịch được công khai.

**Luồng chính:**
1. Người xem mở trang tài chính công khai.
2. Hệ thống tải dữ liệu được phép công khai.
3. Backend tổng hợp các khoản thu đã xác nhận.
4. Backend tổng hợp các khoản chi được ghi nhận.
5. Hệ thống hiển thị tổng thu và tổng chi.
6. Người xem chọn chiến dịch cần kiểm tra.
7. Hệ thống hiển thị các khoản thu chi công khai
   và chứng từ được phép hiển thị.

**Luồng ngoại lệ:**
- Chưa có dữ liệu: Hiển thị trạng thái trống.
- Lỗi API: Thông báo không tải được dữ liệu.
- Dữ liệu riêng tư: Không đưa vào kết quả công khai.
- Giao dịch pending: Không cộng vào tổng thu.

**Hậu điều kiện:**
- Người xem kiểm tra được báo cáo công khai.
- Không lộ thông tin hồ sơ hoặc chứng từ riêng tư.

---

## USE CASE TỔNG - CẦN GHÉP VỚI TV2

TV1:
- UC01: Đăng nhập.
- UC02: Nộp hồ sơ.
- UC03: Xác minh hồ sơ.
- UC04: Xem thu chi công khai.

TV2 (chờ xác nhận chi tiết):
- UC05: Tạo và công khai chiến dịch.
- UC06: Quyên góp tiền.
- UC07: Quyên góp hiện vật.
- UC08: Hỏi chatbot.

## Ghi chú review

- Xác nhận quy tắc quyền của từng tác nhân.
- Chốt các trường dữ liệu bắt buộc cho hồ sơ.
- Thống nhất quy trình thay đổi trạng thái.
- Thống nhất dữ liệu tài chính được công khai.
- Ghép Use Case của TV2 trước khi chốt sơ đồ tổng.
