# Kế hoạch tuần 1 (18/11/2026 – 24/11/2026)

**Mục tiêu tuần:** Chốt phạm vi MVP, có SRS bản nháp, Use Case, ERD, wireframe chính, API contract cho các module đầu tiên, và skeleton frontend + backend chạy được trên cả hai máy.

**Nguyên tắc tuần 1:** Mỗi người phân tích – thiết kế **module của mình** (xem [01-phan-cong.md](01-phan-cong.md)):
- **TV1:** auth, profiles, verification, finance, rag (dữ liệu)
- **TV2:** campaigns, donations, audit/chung, rag (chatbot)

**Họp nhóm:** Ngày 1 (kick-off, 30 phút) · Ngày 4 (chốt quy trình xác minh + quyên góp, 20 phút) · Ngày 7 (review tuần + chốt backlog sprint 2, 30 phút).

## Lịch theo ngày

| Ngày | TV1 | TV2 | Kết quả chung (cuối ngày) |
|------|-----|-----|---------------------------|
| **1** – T4 18/11 | Liệt kê màn hình + nghiệp vụ: đăng nhập, hồ sơ, xác minh, thu chi | Liệt kê màn hình + nghiệp vụ: chiến dịch, quyên góp tiền/hiện vật, chatbot | **Chốt phạm vi MVP** (A01) → `docs/scope-mvp.md` |
| **2** – T5 19/11 | Use Case: Đăng nhập, Nộp hồ sơ, Xác minh hồ sơ, Công khai thu chi + **ghép sơ đồ Use Case tổng** (A03) | Use Case: Tạo/công khai chiến dịch, Quyên góp tiền, Quyên góp hiện vật, Hỏi chatbot | **SRS bản nháp** (A02) → `docs/srs.md` |
| **3** – T6 20/11 | Bảng: users, beneficiary_profiles, verification_requests, expense_records + wireframe Đăng nhập, Form hồ sơ (A05a) | Bảng: campaigns, donations, payment_transactions, in_kind_donations, audit_logs + wireframe Home, Danh sách/Chi tiết chiến dịch (A05b) + **ghép ERD tổng** (A04) | **Review chéo** ERD ↔ wireframe |
| **4** – T7 21/11 | Sơ đồ trạng thái hồ sơ + wireframe Admin duyệt hồ sơ, Trang tài chính công khai | Sơ đồ trạng thái chiến dịch, giao dịch, hiện vật + wireframe Quyên góp, Chatbot, Admin chiến dịch | **Chốt quy trình xác minh & quyên góp** (họp) |
| **5** – CN 22/11 | Tạo Next.js skeleton (TS + Tailwind) + layout gốc trong `frontend/` | Tạo FastAPI skeleton theo cấu trúc module + kết nối PostgreSQL (Docker) trong `backend/` | **Mỗi người chạy được cả FE + BE + DB trên máy mình** |
| **6** – T2 23/11 | API contract: Auth, Profiles, Verification (A07) + Component/Deployment Diagram nháp (A06) | API contract: quy ước chung (lỗi, phân trang, auth header) + Campaigns, Donations (A07) | **Thống nhất API contract** → `docs/api-contract.md` |
| **7** – T3 24/11 | Tạo issues sprint 2 cho module mình; review PR của TV2 | Migration đầu tiên (Alembic): users, audit_logs; tạo issues sprint 2; review PR của TV1 | **Chốt backlog sprint 2** |

## Checklist chi tiết

### TV1
- [ ] Danh sách màn hình + nghiệp vụ module auth/profiles/verification/finance (Ngày 1)
- [ ] 4 Use Case có luồng chính + ngoại lệ; sơ đồ Use Case tổng → `docs/diagrams/use-case.drawio` (Ngày 2)
- [ ] Thiết kế 4 bảng của module mình, gửi TV2 ghép ERD (Ngày 3)
- [ ] Wireframe: Đăng nhập/Đăng ký, Form hồ sơ, Trạng thái hồ sơ, Admin duyệt hồ sơ, Tài chính công khai → `docs/wireframes/` (Ngày 3–4)
- [ ] Sơ đồ trạng thái hồ sơ: draft → submitted → need_more_info → approved / rejected (Ngày 4)
- [ ] `frontend/` chạy được `npm run dev` + layout gốc + README (Ngày 5)
- [ ] API contract cho Auth, Profiles, Verification (Ngày 6)
- [ ] Component/Deployment Diagram nháp → `docs/diagrams/` (Ngày 6)
- [ ] Issues sprint 2 cho module mình (Ngày 7)

### TV2
- [x] Danh sách màn hình + nghiệp vụ module campaigns/donations/chatbot (Ngày 1) → `docs/scope-mvp.md` mục 3
- [x] 4 Use Case có luồng chính + ngoại lệ, gửi TV1 ghép sơ đồ (Ngày 2) → `docs/use-cases.md` mục 2, phần TV2 trong `docs/srs.md`
- [ ] Thiết kế 5 bảng của module mình + **ghép ERD tổng** → `docs/diagrams/erd.drawio` (Ngày 3)
- [ ] Wireframe: Home, Danh sách/Chi tiết chiến dịch, Quyên góp, Chatbot, Admin chiến dịch → `docs/wireframes/` (Ngày 3–4)
- [ ] Sơ đồ trạng thái: chiến dịch (draft → published → closed), giao dịch (pending → confirmed / failed), hiện vật (pledged → received → delivered) (Ngày 4)
- [ ] `backend/` chạy được `uvicorn` + `/health` + kết nối DB + cấu trúc thư mục module + README (Ngày 5)
- [ ] API contract: quy ước chung + Campaigns, Donations (Ngày 6)
- [ ] Migration đầu tiên: `users`, `audit_logs` (Ngày 7)
- [ ] Issues sprint 2 cho module mình (Ngày 7)

### Cả hai
- [ ] `docs/scope-mvp.md`: tác nhân, chức năng MVP (F01–F08), chức năng **không** làm, tiêu chí nghiệm thu (Ngày 1)
- [ ] `docs/srs.md`: yêu cầu chức năng có mã + yêu cầu phi chức năng — mỗi người viết phần module mình (Ngày 2)
- [ ] Mỗi người clone repo và chạy được **cả** frontend lẫn backend (Ngày 5)
- [ ] Review ít nhất 1 PR của người kia (Ngày 5–7)

## Tiêu chí hoàn thành tuần 1

- [ ] `docs/` có: scope-mvp, srs, use-case, erd, wireframe chính, api-contract
- [ ] Cả hai máy chạy được frontend + backend + database
- [ ] Backlog sprint 2 đã thành issues, mỗi issue có người phụ trách
- [ ] Tất cả thay đổi đi qua PR

## Rủi ro tuần này

| Rủi ro | Xử lý |
|--------|-------|
| Bàn cãi phạm vi kéo dài | Bám mục 1.2 tài liệu kế hoạch; mọi thứ ngoài F01–F08 ghi vào "để sau" |
| Hai người thiết kế bảng chồng chéo (vd. `users`, `campaigns`) | TV2 làm người ghép ERD; review chéo bắt buộc Ngày 3 |
| Một người chưa quen FE hoặc BE | Ngày 5 làm skeleton xong thì người kia clone, chạy thử và hỏi ngay; hai người pair 30 phút |
| Môi trường hai máy khác nhau | Docker cho DB; ghi rõ phiên bản Node/Python trong README |
