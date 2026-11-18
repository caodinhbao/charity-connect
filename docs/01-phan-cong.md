# Phân công công việc – Nhóm 2 người

- **TV1 – Frontend / UI**: Next.js, layout, auth UI, trang danh sách/chi tiết, nộp hồ sơ, giao diện Admin, UI chatbot. Hỗ trợ: Use Case, UI/UX, E2E test; nhận thêm API CRUD đơn giản khi UI chính xong.
- **TV2 – Backend / AI**: FastAPI, database, migration, phân quyền, chiến dịch, quyên góp, thu chi, chatbot RAG. Hỗ trợ: ERD, Component/Deployment Diagram, REST API, triển khai, unit/API test.
- **Cả hai**: SRS/SAD, lựa chọn kiến trúc, backlog, review code, test tích hợp, slide & demo.

> **Nguyên tắc phân tải:** Ưu tiên ổn định nghiệp vụ trước AI. Khi giao diện chính hoàn tất, TV1 nhận một phần API đọc/CRUD; TV2 ưu tiên nghiệp vụ rủi ro: xác minh, giao dịch, phân quyền.

## Bảng phân công theo giai đoạn

| Giai đoạn | Tuần | TV1 – Frontend / UI | TV2 – Backend / AI | Cả hai |
|-----------|------|---------------------|--------------------|--------|
| A. Phân tích & thiết kế | 1–2 | A03 Use Case, A05 Wireframe | A04 ERD + mô hình trạng thái, A06 Component/Deployment + API contract | A01 Phạm vi MVP, A02 SRS |
| B. Nền tảng & xác thực | 3–4 | B03 Layout + component UI, B05 Login/logout + route guard | B02 DB + migration + seed, B04 Auth/RBAC API | B01 Repo + cấu trúc code |
| C. Hồ sơ & chiến dịch | 5–7 | C02 Form hồ sơ + trạng thái, C05 UI chiến dịch + duyệt Admin | C01 API hồ sơ + upload, C03 API xác minh, C04 API chiến dịch | Test tích hợp luồng hồ sơ → chiến dịch |
| D. Quyên góp & minh bạch | 8–9 | D03 UI đóng góp + lịch sử, D05 UI công khai tài chính | D01 Thanh toán sandbox, D02 API hiện vật, D04 API chi tiêu/báo cáo | Đối soát số liệu |
| E. AI RAG | 10–11 | E04 UI chatbot (*có thể nhận API CRUD đơn giản*) | E01 Ingestion/embedding, E02 Semantic search, E03 Chatbot LLM | E05 Bộ kiểm thử AI |
| F. Kiểm thử & triển khai | 12–14 | F02 E2E test | F01 Unit/API test, F04 Triển khai demo | F03 Bảo mật, F05 SAD, F06 Slide + demo |

## Tổng khối lượng (ước tính theo số task)

| | TV1 | TV2 | Cả hai |
|--|-----|-----|--------|
| Số task chính | 10 | 15 | 7 |

TV2 nặng hơn → các điểm cân bằng tải đã thống nhất:

1. **Tuần 5–7**: khi xong C02, TV1 nhận API đọc danh sách/chi tiết chiến dịch (phần GET của C04) dưới sự review của TV2.
2. **Tuần 8–9**: TV1 viết API báo cáo công khai (chỉ đọc) cho D04.
3. **Tuần 10–11**: TV1 chuẩn bị dữ liệu FAQ/quy trình cho RAG và soạn bộ câu hỏi kiểm thử E05.
4. RAG chỉ bắt đầu khi tài chính (D01–D05) đã ổn định.

## Quy tắc review chéo

- PR của TV1 → TV2 review (đặc biệt phần gọi API, xử lý token).
- PR của TV2 → TV1 review (đặc biệt API contract có khớp UI không).
- Thay đổi API contract (`docs/api-contract.md`) bắt buộc cả hai đồng ý.
