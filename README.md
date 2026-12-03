# CharityConnect

Nền tảng kết nối từ thiện tích hợp AI, RAG và LLM — Đồ án Software Architecture (nhóm 2 người, 14 tuần).

> **Định hướng chính:** Làm hoàn chỉnh luồng **gửi hồ sơ → xác minh → chiến dịch → quyên góp → thu chi → Chatbot RAG**.
> Không làm mobile, Microservices hoặc AI tự xác minh trong MVP.

## Kiến trúc

**Modular Monolith**: 1 Frontend + 1 Backend + 1 Database.

| Tầng | Công nghệ |
|------|-----------|
| Frontend | TypeScript + Next.js + Tailwind CSS |
| Backend | Python + FastAPI (chia module: auth, profiles, verification, campaigns, donations, finance, rag) |
| Database | PostgreSQL + pgvector |
| AI | LLM API + RAG (không tự train mô hình) |
| Lưu tệp | Object storage / Cloudinary |
| DevOps | Docker Compose, GitHub (PR), GitHub Projects |

## Cấu trúc repository

```
charity-connect/
├── frontend/            # Next.js app
├── backend/             # FastAPI app
├── docs/                # SRS, SAD, sơ đồ, kế hoạch
│   ├── 01-phan-cong.md
│   ├── 02-ke-hoach-tuan-1.md
│   ├── 03-backlog.md
│   ├── diagrams/
│   └── wireframes/
├── docker-compose.yml
├── .env.example
└── README.md
```

## Chạy môi trường phát triển

Yêu cầu: Docker Desktop (đang chạy). Dùng `docker compose` hoặc `docker-compose` tuỳ máy.

**Cách 1 – Chạy toàn bộ bằng Docker** (không cần cài Python):

```bash
cp .env.example .env
docker compose up -d --build   # db (5432) + backend (8000, tự chạy migration) + frontend (3000)
docker compose logs -f backend # xem log
docker compose down            # tắt (dữ liệu DB vẫn giữ trong volume pgdata)
```

Kiểm tra: web http://localhost:3000 · http://localhost:8000/health → `{"status": "ok", "database": "ok"}` · API docs: http://localhost:8000/docs

**Cách 2 – Chỉ chạy DB bằng Docker, backend/frontend chạy trực tiếp** (để sửa code, tự reload): xem [backend/README.md](backend/README.md) và [frontend/README.md](frontend/README.md).

> Đổi nhánh rồi `--build` lại: nếu DB đã chạy migration của nhánh khác mới hơn, backend báo `Can't locate revision` và khởi động lại liên tục. Chuyển về nhánh có migration đó (hoặc `docker compose down -v` để xoá DB dev và tạo lại).

### Dữ liệu demo

```bash
docker compose exec backend python -m app.scripts.seed
```

Tạo dữ liệu mẫu qua đúng các hàm nghiệp vụ (số "đã nhận", trạng thái, audit log khớp quy tắc); chạy lại không tạo trùng. Mật khẩu mọi tài khoản: `Demo12345` (dữ liệu giả).

| Vai trò | Tài khoản | Dùng để demo |
|---------|-----------|--------------|
| Admin | `admin.demo@example.com` | Duyệt hồ sơ `nam.do@` đang chờ; tạo chiến dịch từ hồ sơ Tùng/Minh; tiếp nhận/bàn giao hiện vật |
| Nhà hảo tâm | `an.nguyen@`, `binh.tran@`, `cuong.le@example.com` | Quyên góp, lịch sử (có giao dịch thành công, ẩn danh, đang xử lý, thất bại; hiện vật đủ trạng thái) |
| Người cần hỗ trợ | `hoa.pham@` … `tung.phan@` (đã duyệt), `nam.do@` (chờ duyệt), `yen.ngo@` (cần bổ sung), `khoa.trinh@` (bị từ chối), `mai.anh@` (nháp) | Hồ sơ ở mọi trạng thái |

Chiến dịch mẫu: đang gây quỹ (nổi bật, gần đạt 89%, mới mở), bản nháp, đã kết thúc vượt mục tiêu (109%).

## CI

GitHub Actions ([.github/workflows/ci.yml](.github/workflows/ci.yml)) chạy trên mọi PR và khi push vào `main`:

| Job | Làm gì |
|-----|--------|
| Backend – test | Postgres + pgvector thật, `alembic check` (model khớp migration), `pytest` (thiếu DB là fail) |
| Backend – build Docker image | Đảm bảo `backend/Dockerfile` build được |
| Frontend – lint, test & build | `npm ci`, `lint`, `typecheck`, `test` (Vitest), `build` |
| Frontend – build Docker image | Đảm bảo `frontend/Dockerfile` build được |

PR chỉ merge khi CI xanh.

## Thành viên & phân công

Cả hai làm **full-stack** (FastAPI + Next.js), chia theo module:

| Thành viên | Module sở hữu (BE + FE) | Nền tảng |
|-----------|-------------------------|----------|
| TV1 | auth, profiles, verification, finance, rag (ingestion + search) | Layout, UI kit, API client |
| TV2 | campaigns, donations, audit/chung, rag (chatbot + UI) | Database, migration, Docker, CI, triển khai |

Chi tiết: [docs/01-phan-cong.md](docs/01-phan-cong.md) · Kế hoạch tuần 1: [docs/02-ke-hoach-tuan-1.md](docs/02-ke-hoach-tuan-1.md) · Backlog: [docs/03-backlog.md](docs/03-backlog.md)

## Quy ước làm việc

- Nhánh `main` luôn chạy được; mỗi chức năng một nhánh: `feature/<mã-task>-<mô-tả>` (vd. `feature/B04-auth-api`), tài liệu: `docs/<mã-task>-<mô-tả>`.
- Mọi thay đổi gộp qua **Pull Request**, người còn lại review.
- Commit message: `<mã-task>: <mô tả ngắn>` (vd. `A04: thêm ERD bản nháp`).
- Họp ngắn 2 lần/tuần (15–20 phút).
- Không commit file `.env`, khóa API hay mật khẩu.
