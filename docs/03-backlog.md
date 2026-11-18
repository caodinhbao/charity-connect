# Backlog toàn dự án (14 tuần)

Đánh dấu `[x]` sau khi task đã được review và merge. TV1 = Frontend; TV2 = Backend & AI.

## A. Khảo sát và thiết kế (Tuần 1–2)
| | Mã | Đầu việc | Người | Kết quả cần đạt |
|--|----|----------|-------|-----------------|
| [ ] | A01 | Chốt tác nhân, yêu cầu MVP, chức năng không làm | Cả hai | Tài liệu phạm vi và tiêu chí nghiệm thu |
| [ ] | A02 | Viết SRS và yêu cầu phi chức năng | Cả hai | Danh sách yêu cầu được đánh mã |
| [ ] | A03 | Use Case và mô tả luồng chính/ngoại lệ | TV1 | Sơ đồ + ≥ 5 Use Case quan trọng |
| [ ] | A04 | ERD, mô hình trạng thái hồ sơ/chiến dịch | TV2 | Có khóa ngoại, quy tắc nghiệp vụ |
| [ ] | A05 | Wireframe trang chủ, chiến dịch, hồ sơ, Admin | TV1 | Thiết kế trang chính được thống nhất |
| [ ] | A06 | Component/Deployment Diagram và API contract | TV2 | Sơ đồ + thống nhất URL + JSON |

## B. Nền tảng và xác thực (Tuần 3–4)
| | Mã | Đầu việc | Người | Kết quả cần đạt |
|--|----|----------|-------|-----------------|
| [ ] | B01 | Khởi tạo repo, README, cấu trúc frontend/backend | Cả hai | Hai máy chạy được code |
| [ ] | B02 | Tạo database, migration, dữ liệu seed | TV2 | Tạo lại CSDL thành công |
| [ ] | B03 | Layout responsive và component UI | TV1 | Header, menu, form, thông báo lỗi |
| [ ] | B04 | API auth, role, permission | TV2 | User không vào được API Admin |
| [ ] | B05 | Tích hợp login/logout và route guard | TV1 | Đăng nhập được trên giao diện |

## C. Nghiệp vụ hồ sơ & chiến dịch (Tuần 5–7)
| | Mã | Đầu việc | Người | Kết quả cần đạt |
|--|----|----------|-------|-----------------|
| [ ] | C01 | API tạo/xem/cập nhật hồ sơ, upload có kiểm soát | TV2 | Không xem được hồ sơ người khác |
| [ ] | C02 | Form hồ sơ và trạng thái duyệt | TV1 | Người dùng gửi hồ sơ thành công |
| [ ] | C03 | API Admin xác minh, duyệt/từ chối | TV2 | Có lý do và audit log |
| [ ] | C04 | API chiến dịch, lọc, phân trang | TV2 | Chỉ trả chiến dịch được phép xem |
| [ ] | C05 | Giao diện chiến dịch và duyệt Admin | TV1 | Demo hồ sơ → chiến dịch công khai |

## D. Quyên góp & minh bạch (Tuần 8–9)
| | Mã | Đầu việc | Người | Kết quả cần đạt |
|--|----|----------|-------|-----------------|
| [ ] | D01 | Thanh toán sandbox/mô phỏng có xác nhận | TV2 | Không cộng tiền pending/trùng |
| [ ] | D02 | API hiện vật: cam kết, xác nhận nhận | TV2 | Phân biệt cam kết và đã nhận |
| [ ] | D03 | UI đóng góp tiền/hiện vật, lịch sử | TV1 | Thể hiện rõ mọi trạng thái |
| [ ] | D04 | API chi tiêu, báo cáo, tổng hợp thu chi | TV2 | Khớp các khoản thu hợp lệ |
| [ ] | D05 | UI công khai tài chính và thanh tiến độ | TV1 | Dữ liệu kiểm tra được nguồn |

## E. AI RAG (Tuần 10–11)
| | Mã | Đầu việc | Người | Kết quả cần đạt |
|--|----|----------|-------|-----------------|
| [ ] | E01 | Ingestion + embedding cho chiến dịch công khai | TV2 | Lưu pgvector + metadata nguồn |
| [ ] | E02 | API semantic search + kiểm tra quyền | TV2 | Truy xuất đúng dữ liệu được phép |
| [ ] | E03 | API chatbot tích hợp LLM và trích dẫn | TV2 | Không có nguồn thì trả lời phù hợp |
| [ ] | E04 | UI chatbot, lịch sử tạm, nguồn tham khảo | TV1 | Có loading, báo lỗi, liên kết nguồn |
| [ ] | E05 | Tạo và chạy bộ kiểm thử AI | Cả hai | Bảng test case và kết quả (≥ 8/10) |

## F. Kiểm thử, tài liệu và triển khai (Tuần 12–14)
| | Mã | Đầu việc | Người | Kết quả cần đạt |
|--|----|----------|-------|-----------------|
| [ ] | F01 | Unit/API test: quyền, trạng thái, khoản tiền | TV2 | Luồng trọng yếu đạt test |
| [ ] | F02 | E2E test toàn hệ thống | TV1 | Demo qua các vai trò không lỗi chính |
| [ ] | F03 | Kiểm tra lộ tài liệu, token, file upload, log | Cả hai | Xử lý lỗ hổng nghiêm trọng |
| [ ] | F04 | Triển khai demo và README | TV2 | Có URL và hướng dẫn chạy |
| [ ] | F05 | Hoàn thiện SAD, sơ đồ, QA scenarios | Cả hai | Tài liệu khớp sản phẩm |
| [ ] | F06 | Slide và kịch bản demo | Cả hai | Kịch bản 8–12 phút chạy ổn định |

## Điều kiện hoàn thành dự án
- [ ] Người cần giúp đỡ gửi hồ sơ và theo dõi trạng thái
- [ ] Admin xác minh, từ chối có lý do và duyệt chiến dịch
- [ ] Nhà hảo tâm đóng góp qua sandbox; chỉ tính giao dịch đã xác nhận
- [ ] Hiện vật có trạng thái cam kết, đã tiếp nhận, đã bàn giao
- [ ] Thu chi công khai có số liệu, chứng từ, không sửa xoá tuỳ tiện
- [ ] Chatbot trả lời có dẫn nguồn, không lộ hồ sơ riêng tư
- [ ] Website chạy trên hosting demo, có seed data, README, test case
