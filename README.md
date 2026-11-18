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

```bash
cp .env.example .env
docker compose up -d db      # PostgreSQL + pgvector tại localhost:5432
```

Hướng dẫn chạy frontend/backend sẽ được bổ sung trong `frontend/README.md` và `backend/README.md` (Ngày 5 – tuần 1).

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
