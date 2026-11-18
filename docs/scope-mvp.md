# CharityConnect - Phạm vi MVP

**Trạng thái:** Dự thảo A01 - chờ TV1 và TV2 thống nhất

## 1. Mục tiêu

CharityConnect là nền tảng kết nối người cần hỗ trợ
với nhà hảo tâm, giúp quản lý hồ sơ, xác minh,
chiến dịch, quyên góp và công khai thu chi.

## 2. Tác nhân hệ thống (đề xuất)

- Khách: Xem chiến dịch và thông tin công khai.
- Người cần hỗ trợ: Tạo và theo dõi hồ sơ.
- Nhà hảo tâm: Quyên góp tiền hoặc hiện vật.
- Admin: Xác minh hồ sơ, quản lý và kiểm tra dữ liệu.

## 3. Chức năng MVP (đề xuất F01-F08)

| Mã | Chức năng | Phụ trách |
|----|-----------|-----------|
| F01 | Đăng ký, đăng nhập, phân quyền | TV1 |
| F02 | Tạo hồ sơ và tải minh chứng | TV1 |
| F03 | Admin xác minh hồ sơ | TV1 |
| F04 | Tạo, công khai và xem chiến dịch | TV2 |
| F05 | Quyên góp tiền sandbox | TV2 |
| F06 | Quyên góp hiện vật | TV2 |
| F07 | Công khai thu chi, quản lý khoản chi | TV1 |
| F08 | Chatbot AI RAG có dẫn nguồn | TV1 + TV2 |

## 4. Màn hình do TV1 phụ trách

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

## 5. Quy tắc nghiệp vụ TV1

### 5.1. Xác thực
- Người chưa đăng nhập không được sử dụng chức năng riêng tư.
- Người dùng thường không được gọi API dành cho Admin.
- Kiểm tra phân quyền tại Backend, không chỉ tại giao diện.

### 5.2. Hồ sơ
- Người dùng chỉ được xem/sửa hồ sơ của chính mình.
- File minh chứng phải được kiểm tra quyền truy cập.
- Trạng thái: draft, submitted, need_more_info,
  approved, rejected.

### 5.3. Xác minh
- Chỉ Admin được duyệt hoặc từ chối hồ sơ.
- Khi từ chối hoặc yêu cầu bổ sung phải ghi lý do.
- Thao tác xác minh quan trọng phải có audit log.

### 5.4. Tài chính
- Chỉ cộng các khoản quyên góp đã xác nhận.
- Các khoản chi phải có thông tin kiểm tra được.
- Không sửa/xóa tùy tiện lịch sử tài chính.
- Dữ liệu công khai không được lộ thông tin riêng tư.

## 6. Chức năng cần TV2 bổ sung/xác nhận

- Trang chủ và danh sách/chi tiết chiến dịch.
- Admin tạo, công khai chiến dịch.
- Quyên góp tiền sandbox và lịch sử.
- Quyên góp hiện vật và trạng thái bàn giao.
- Giao diện chatbot và cơ chế trích dẫn nguồn.

## 7. Ngoài phạm vi MVP (đề xuất)

- Thanh toán tiền thật trong môi trường production.
- Vận chuyển hiện vật tự động.
- AI tự động duyệt hồ sơ thay Admin.
- Ứng dụng mobile native riêng.
- Hệ thống gợi ý nâng cao.

## 8. Tiêu chí nghiệm thu

- Người dùng đăng ký, đăng nhập được.
- Người cần hỗ trợ nộp và theo dõi hồ sơ được.
- Không truy cập được hồ sơ riêng của người khác.
- Admin có thể xác minh hồ sơ và lưu lý do.
- Chỉ hồ sơ hợp lệ được sử dụng để tạo chiến dịch.
- Giao dịch pending không được tính vào tổng thu.
- Hiện vật có trạng thái cam kết, nhận và bàn giao.
- Báo cáo thu chi kiểm tra được nguồn dữ liệu.
- Chatbot có dẫn nguồn, không lộ hồ sơ riêng tư.
- Hệ thống chạy được bản demo.

## 9. Việc cần thống nhất

- Xác nhận mã F01-F08 và phạm vi từng chức năng.
- Xác nhận các vai trò và quyền tương ứng.
- Thống nhất quy trình xác minh và quyên góp.
- Chốt danh sách chức năng để sau MVP.
- TV2 review các mục thuộc module mình.
