# Backlog toàn dự án (14 tuần)

Đánh dấu `[x]` sau khi task đã được review và merge. Cả hai thành viên làm full-stack, chia theo module — xem [01-phan-cong.md](01-phan-cong.md).

Loại: **BE** = Backend, **FE** = Frontend, **TK** = Thiết kế/tài liệu.

## A. Khảo sát và thiết kế (Tuần 1–2)
| | Mã | Đầu việc | Loại | Người | Kết quả cần đạt |
|--|----|----------|------|-------|-----------------|
| [ ] | A01 | Chốt tác nhân, yêu cầu MVP, chức năng không làm | TK | Cả hai | Tài liệu phạm vi và tiêu chí nghiệm thu |
| [ ] | A02 | SRS và yêu cầu phi chức năng (mỗi người viết module mình) | TK | Cả hai | Danh sách yêu cầu được đánh mã |
| [ ] | A03 | Use Case: tổng hợp sơ đồ + mô tả luồng | TK | TV1 | Sơ đồ + ≥ 8 Use Case |
| [ ] | A04 | ERD tổng + mô hình trạng thái | TK | TV2 | Có khóa ngoại, quy tắc nghiệp vụ |
| [ ] | A05a | Wireframe: đăng nhập, hồ sơ, Admin duyệt hồ sơ, tài chính | TK | TV1 | Được cả hai thống nhất |
| [ ] | A05b | Wireframe: Home, chiến dịch, quyên góp, chatbot, Admin chiến dịch | TK | TV2 | Được cả hai thống nhất |
| [ ] | A06 | Component / Deployment Diagram | TK | TV1 | Sơ đồ khớp kiến trúc Modular Monolith |
| [ ] | A07 | API contract (mỗi người viết module mình) | TK | Cả hai | Thống nhất URL + JSON + mã lỗi |

## B. Nền tảng và xác thực (Tuần 3–4)
| | Mã | Đầu việc | Loại | Người | Kết quả cần đạt |
|--|----|----------|------|-------|-----------------|
| [x] | B01 | Khởi tạo repo, README, cấu trúc frontend/backend | — | Cả hai | Repo trên GitHub |
| [ ] | B02 | Database, migration, dữ liệu seed | BE | TV2 | Tạo lại CSDL thành công |
| [x] | B03 | Layout responsive, UI kit, API client | FE | TV1 | Header, menu, form, thông báo lỗi dùng chung |
| [x] | B04 | API auth, role, permission (`require_admin`) | BE | TV1 | User không vào được API Admin |
| [x] | B05 | Login/Register/logout + route guard | FE | TV1 | Đăng nhập được trên giao diện |
| [ ] | B06 | Module chung: audit log, xử lý lỗi, phân trang | BE | TV2 | Module khác dùng lại được |
| [ ] | B07 | Docker Compose đầy đủ (db + be + fe) + CI GitHub Actions | BE | TV2 | `docker compose up` chạy toàn hệ thống; PR tự chạy test |

## C. Hồ sơ & chiến dịch (Tuần 5–7)
| | Mã | Đầu việc | Loại | Người | Kết quả cần đạt |
|--|----|----------|------|-------|-----------------|
| [x] | C01 | API tạo/xem/cập nhật hồ sơ, upload có kiểm soát | BE | TV1 | Không xem được hồ sơ người khác |
| [ ] | C02 | Form hồ sơ + trang trạng thái duyệt | FE | TV1 | Người dùng gửi hồ sơ thành công |
| [x] | C03 | API Admin xác minh, duyệt/từ chối | BE | TV1 | Có lý do và audit log |
| [ ] | C04 | UI Admin duyệt hồ sơ | FE | TV1 | Duyệt/từ chối có lý do trên giao diện |
| [x] | C05 | API chiến dịch: tạo từ hồ sơ hợp lệ, lọc, phân trang | BE | TV2 | Chỉ trả chiến dịch được phép xem |
| [x] | C06 | UI danh sách + chi tiết chiến dịch, tiến độ | FE | TV2 | Lọc, phân trang, xem chi tiết |
| [ ] | C07 | UI Admin tạo/công khai chiến dịch | FE | TV2 | Demo hồ sơ → chiến dịch công khai |
| [ ] | C08 | Trang chủ + chiến dịch nổi bật | FE | TV2 | Trang chủ responsive |

## D. Quyên góp & minh bạch (Tuần 8–9)
| | Mã | Đầu việc | Loại | Người | Kết quả cần đạt |
|--|----|----------|------|-------|-----------------|
| [x] | D01 | Thanh toán sandbox có xác nhận + idempotency | BE | TV2 | Không cộng tiền pending/trùng |
| [x] | D02 | API hiện vật: cam kết → tiếp nhận → bàn giao | BE | TV2 | Phân biệt cam kết và đã nhận |
| [x] | D03 | UI quyên góp tiền/hiện vật + lịch sử | FE | TV2 | Thể hiện rõ mọi trạng thái |
| [ ] | D04 | API chi tiêu, báo cáo, tổng hợp thu chi | BE | TV1 | Khớp các khoản thu đã xác nhận |
| [ ] | D05 | UI công khai tài chính + thanh tiến độ | FE | TV1 | Dữ liệu kiểm tra được nguồn |
| [ ] | D06 | UI Admin quản lý khoản chi + chứng từ | FE | TV1 | Không sửa/xoá tuỳ tiện, có audit log |

## E. AI RAG (Tuần 10–11)
| | Mã | Đầu việc | Loại | Người | Kết quả cần đạt |
|--|----|----------|------|-------|-----------------|
| [ ] | E01 | Ingestion + embedding cho dữ liệu công khai | BE | TV1 | Lưu pgvector + metadata nguồn |
| [ ] | E02 | API semantic search + lọc quyền | BE | TV1 | Truy xuất đúng dữ liệu được phép |
| [ ] | E03 | API chatbot tích hợp LLM + trích dẫn | BE | TV2 | Không có nguồn thì trả lời phù hợp |
| [ ] | E04 | UI chatbot, lịch sử tạm, nguồn tham khảo | FE | TV2 | Có loading, báo lỗi, liên kết nguồn |
| [ ] | E05 | Soạn dữ liệu FAQ / quy trình hỗ trợ | TK | TV2 | Bộ tài liệu công khai cho RAG |
| [ ] | E06 | Bộ kiểm thử AI (10–20 câu) | TK | Cả hai | Đạt ≥ 8/10 câu rõ ràng |

## F. Kiểm thử, tài liệu và triển khai (Tuần 12–14)
| | Mã | Đầu việc | Loại | Người | Kết quả cần đạt |
|--|----|----------|------|-------|-----------------|
| [ ] | F01 | Unit/API test cho module mình | BE | Cả hai | Quyền, trạng thái, khoản tiền đạt test |
| [ ] | F02 | E2E test luồng mình (TV1: hồ sơ → xác minh → thu chi; TV2: chiến dịch → quyên góp → chatbot) | FE | Cả hai | Demo qua các vai trò không lỗi chính |
| [ ] | F03 | Kiểm tra lộ tài liệu, token, file upload, log | — | Cả hai | Xử lý lỗ hổng nghiêm trọng |
| [ ] | F04 | Triển khai bản demo | BE | TV2 | Có URL demo |
| [ ] | F05 | Hoàn thiện SAD, sơ đồ, QA scenarios | TK | Cả hai | Tài liệu khớp sản phẩm |
| [ ] | F06 | Slide và kịch bản demo | TK | Cả hai | Kịch bản 8–12 phút chạy ổn định |
| [ ] | F07 | Dữ liệu demo + hướng dẫn chạy trong README | TK | TV1 | Người ngoài chạy lại được |

## Điều kiện hoàn thành dự án
- [ ] Người cần giúp đỡ gửi hồ sơ và theo dõi trạng thái
- [ ] Admin xác minh, từ chối có lý do và duyệt chiến dịch
- [ ] Nhà hảo tâm đóng góp qua sandbox; chỉ tính giao dịch đã xác nhận
- [ ] Hiện vật có trạng thái cam kết, đã tiếp nhận, đã bàn giao
- [ ] Thu chi công khai có số liệu, chứng từ, không sửa xoá tuỳ tiện
- [ ] Chatbot trả lời có dẫn nguồn, không lộ hồ sơ riêng tư
- [ ] Website chạy trên hosting demo, có seed data, README, test case
