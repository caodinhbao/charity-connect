# Phân công công việc – Nhóm 2 người (Full-stack, chia theo module)

Cả hai thành viên đều làm **cả Backend (FastAPI) và Frontend (Next.js)**. Công việc chia theo **module dọc**: ai sở hữu module nào thì làm trọn từ bảng dữ liệu → API → giao diện → test của module đó. Cách chia này khớp với kiến trúc Modular Monolith và giảm việc chờ nhau.

## Module sở hữu

| | TV1 | TV2 |
|--|-----|-----|
| **Module nghiệp vụ** | `auth` – Đăng nhập, phân quyền (RBAC)<br>`profiles` – Hồ sơ hoàn cảnh, upload minh chứng<br>`verification` – Admin xác minh hồ sơ<br>`finance` – Thu chi, báo cáo công khai<br>`rag` (phần dữ liệu) – Ingestion, embedding, semantic search | `campaigns` – Chiến dịch, trang chủ<br>`donations` – Quyên góp tiền sandbox + hiện vật<br>`audit` + phần chung backend (lỗi, phân trang)<br>`rag` (phần hội thoại) – Chatbot LLM, trích dẫn, UI chat |
| **Nền tảng** | Frontend: layout, UI kit, API client | Backend: database, migration, seed, Docker Compose, CI |
| **Rủi ro chính phụ trách** | Phân quyền, bảo mật hồ sơ & file upload | Giao dịch tiền (idempotency, không cộng pending) |
| **Tài liệu tổng hợp** | Use Case, Component/Deployment Diagram | ERD, mô hình trạng thái |

## Bảng phân công theo giai đoạn

| Giai đoạn | Tuần | TV1 | TV2 | Cả hai |
|-----------|------|-----|-----|--------|
| A. Phân tích & thiết kế | 1–2 | A03 Use Case (tổng hợp), A05a Wireframe module mình, A06 Component/Deployment Diagram | A04 ERD + trạng thái (tổng hợp), A05b Wireframe module mình | A01 Phạm vi MVP, A02 SRS, A07 API contract (mỗi người viết module của mình) |
| B. Nền tảng & xác thực | 3–4 | B03 Layout + UI kit (FE), B04 Auth API + RBAC (BE), B05 Login/Register + route guard (FE) | B02 DB + migration + seed (BE), B06 Module chung: audit log, xử lý lỗi, phân trang (BE), B07 Docker Compose đầy đủ + CI GitHub Actions | B01 Repo ✅ |
| C. Hồ sơ & chiến dịch | 5–7 | C01 API hồ sơ + upload (BE), C02 Form hồ sơ + trạng thái (FE), C03 API xác minh + audit (BE), C04 UI Admin duyệt hồ sơ (FE) | C05 API chiến dịch: tạo từ hồ sơ hợp lệ, lọc, phân trang (BE), C06 UI danh sách/chi tiết chiến dịch (FE), C07 UI Admin tạo/công khai chiến dịch (FE), C08 Trang chủ + chiến dịch nổi bật (FE) | Test tích hợp hồ sơ → chiến dịch |
| D. Quyên góp & minh bạch | 8–9 | D04 API chi tiêu + báo cáo thu chi (BE), D05 UI công khai tài chính + thanh tiến độ (FE), D06 UI Admin quản lý khoản chi (FE) | D01 API thanh toán sandbox + idempotency (BE), D02 API hiện vật: cam kết → tiếp nhận → bàn giao (BE), D03 UI quyên góp tiền/hiện vật + lịch sử (FE) | Đối soát số liệu thu |
| E. AI RAG | 10–11 | E01 Ingestion + embedding (BE), E02 Semantic search + lọc quyền (BE) | E03 API chatbot LLM + trích dẫn (BE), E04 UI chatbot (FE), E05 Dữ liệu FAQ/quy trình | E06 Bộ kiểm thử AI |
| F. Kiểm thử & triển khai | 12–14 | F07 Dữ liệu demo + hướng dẫn chạy | F04 Triển khai demo | F01 Unit/API test (module mình), F02 E2E (luồng mình), F03 Bảo mật, F05 SAD, F06 Slide + demo |

## Cân bằng khối lượng

| | TV1 | TV2 |
|--|-----|-----|
| Task riêng | 16 | 16 |
| Task Backend | 6 (B04, C01, C03, D04, E01, E02) | 7 (B02, B06, B07, C05, D01, D02, E03) |
| Task Frontend | 6 (B03, B05, C02, C04, D05, D06) | 5 (C06, C07, C08, D03, E04) |
| Thiết kế / dữ liệu / triển khai | 4 (A03, A05a, A06, F07) | 4 (A04, A05b, E05, F04) |
| Task chung (làm cùng nhau) | 10 | 10 |

Nếu một bên xong sớm, nhận task kế tiếp trong backlog của người kia sau khi trao đổi.

## Điểm phụ thuộc giữa hai người

| Ai cần | Cần gì | Từ ai | Hạn |
|--------|--------|-------|-----|
| TV2 | Auth API + dependency kiểm tra quyền (`get_current_user`, `require_admin`) | TV1 (B04) | Cuối tuần 3 |
| TV1 | Database + migration chạy được, module audit log | TV2 (B02, B06) | Giữa tuần 3 |
| TV2 | Trạng thái hồ sơ "đã duyệt" để tạo chiến dịch | TV1 (C03) | Tuần 6 |
| TV1 | Tổng tiền đã xác nhận để tính báo cáo | TV2 (D01) | Đầu tuần 9 |
| TV2 | API semantic search để gọi từ chatbot | TV1 (E02) | Giữa tuần 10 |
| Cả hai | Layout + UI kit dùng chung | TV1 (B03) | Cuối tuần 3 |

## Quy tắc review chéo

- PR của TV1 → TV2 review, và ngược lại. Không tự merge PR của mình.
- Thay đổi bảng dùng chung (`users`, `campaigns`, `audit_logs`) hoặc API contract cần cả hai đồng ý.
- Mỗi người viết unit/API test cho module của mình trước khi mở PR.
