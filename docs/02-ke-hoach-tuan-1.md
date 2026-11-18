# Kế hoạch tuần 1 (18/11/2026 – 24/11/2026)

**Mục tiêu tuần:** Chốt phạm vi MVP, có SRS bản nháp, Use Case, ERD, wireframe chính, API contract cho Auth, và skeleton frontend/backend chạy được trên cả hai máy.

**Họp nhóm:** Ngày 1 (kick-off, 30 phút) · Ngày 4 (chốt quy trình xác minh, 20 phút) · Ngày 7 (review tuần + chốt backlog sprint 2, 30 phút).

## Lịch theo ngày

| Ngày | TV1 – Frontend / UI | TV2 – Backend / AI | Kết quả chung (cuối ngày) |
|------|--------------------|--------------------|---------------------------|
| **1** – T4 18/11 | Liệt kê màn hình theo 3 vai trò (Khách/Nhà hảo tâm, Người cần giúp, Admin) | Liệt kê nghiệp vụ và trạng thái: hồ sơ, chiến dịch, giao dịch, hiện vật | **Chốt phạm vi MVP** (A01) → `docs/scope-mvp.md` |
| **2** – T5 19/11 | Vẽ Use Case tổng quan + mô tả ≥ 5 Use Case chính (A03) | Liệt kê bảng và quan hệ (users, beneficiary_profiles, verification_requests, campaigns, donations, payment_transactions, in_kind_donations, expense_records, documents, document_chunks, audit_logs) | **SRS bản nháp** (A02) → `docs/srs.md` |
| **3** – T6 20/11 | Wireframe Trang chủ + Danh sách/Chi tiết chiến dịch (A05) | ERD bản nháp với khóa ngoại (A04) | **Review chéo**: dữ liệu UI cần ↔ bảng/API có |
| **4** – T7 21/11 | Wireframe Nộp hồ sơ + trang Admin duyệt (A05) | Ràng buộc nghiệp vụ + sơ đồ trạng thái hồ sơ/chiến dịch/giao dịch (A04) | **Chốt quy trình xác minh** (họp) |
| **5** – CN 22/11 | Tạo Next.js skeleton (TypeScript + Tailwind) trong `frontend/` | Tạo FastAPI skeleton trong `backend/` + kết nối PostgreSQL (docker compose) | **Chạy thử trên hai máy** (B01 bắt đầu) |
| **6** – T2 23/11 | Thiết kế UI đăng nhập/đăng ký (mock theo API contract) | Định nghĩa Auth API: register, login, refresh, me, role (A06) | **Thống nhất API contract** → `docs/api-contract.md` |
| **7** – T3 24/11 | Review UI, tạo issues trên GitHub Projects | Review CSDL, viết migration đầu tiên (Alembic) | **Chốt backlog sprint 2** (tuần 2) |

## Checklist chi tiết

### TV1 – Frontend / UI
- [ ] Danh sách màn hình theo vai trò (Ngày 1)
- [ ] Sơ đồ Use Case tổng quan → `docs/diagrams/use-case.drawio` (Ngày 2)
- [ ] Mô tả ≥ 5 Use Case: Đăng nhập, Nộp hồ sơ, Xác minh hồ sơ, Quyên góp tiền, Hỏi chatbot — có luồng chính + ngoại lệ (Ngày 2)
- [ ] Wireframe: Home, Danh sách chiến dịch, Chi tiết chiến dịch → `docs/wireframes/` (Ngày 3)
- [ ] Wireframe: Form nộp hồ sơ, Trạng thái hồ sơ, Admin duyệt hồ sơ, Admin chiến dịch (Ngày 4)
- [ ] `frontend/` chạy được `npm run dev` + README hướng dẫn (Ngày 5)
- [ ] Màn hình Login/Register (tĩnh, chưa gọi API) (Ngày 6)
- [ ] Tạo issues cho tuần 2–4 trên GitHub Projects (Ngày 7)

### TV2 – Backend / AI
- [ ] Danh sách nghiệp vụ + trạng thái (Ngày 1)
- [ ] Danh sách bảng và quan hệ (Ngày 2)
- [ ] ERD bản nháp → `docs/diagrams/erd.drawio` (Ngày 3)
- [ ] Sơ đồ trạng thái: hồ sơ (draft → submitted → need_more_info → approved/rejected), chiến dịch (draft → published → closed), giao dịch (pending → confirmed/failed) (Ngày 4)
- [ ] `backend/` chạy được `uvicorn` + endpoint `/health` + kết nối DB (Ngày 5)
- [ ] `docs/api-contract.md`: Auth API (URL, request/response JSON, mã lỗi) (Ngày 6)
- [ ] Migration đầu tiên (bảng `users`, `audit_logs`) (Ngày 7)

### Cả hai
- [ ] `docs/scope-mvp.md`: tác nhân, chức năng MVP (F01–F08), chức năng **không** làm, tiêu chí nghiệm thu (Ngày 1)
- [ ] `docs/srs.md`: yêu cầu chức năng có mã + yêu cầu phi chức năng (bảo mật, hiệu năng, khả dụng) (Ngày 2)
- [ ] Mỗi người clone repo, chạy `docker compose up -d db` thành công (Ngày 5)
- [ ] Review ít nhất 1 PR của người kia (Ngày 5–7)

## Tiêu chí hoàn thành tuần 1

- [ ] `docs/` có: scope-mvp, srs, use-case, erd, wireframe chính, api-contract (Auth)
- [ ] Cả hai máy chạy được frontend + backend + database
- [ ] Backlog tuần 2 đã thành issues, có người phụ trách
- [ ] Tất cả thay đổi đi qua PR

## Rủi ro tuần này

| Rủi ro | Xử lý |
|--------|-------|
| Bàn cãi phạm vi kéo dài | Bám mục 1.2 của tài liệu kế hoạch; mọi thứ ngoài F01–F08 ghi vào "để sau" |
| Môi trường hai máy khác nhau | Dùng Docker cho DB, ghi rõ phiên bản Node/Python trong README |
| ERD và wireframe lệch nhau | Review chéo bắt buộc ở Ngày 3 |
