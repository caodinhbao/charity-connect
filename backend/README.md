# Backend – FastAPI

Python **3.11** · FastAPI · SQLAlchemy 2 · PostgreSQL 16 + pgvector (Docker).

## Cấu trúc (Modular Monolith)

```
backend/
├── app/
│   ├── main.py            # tạo FastAPI app, CORS, /health, gắn router các module
│   ├── core/
│   │   ├── config.py      # Settings đọc từ .env (pydantic-settings)
│   │   └── db.py          # engine, SessionLocal, Base, get_db, check_db
│   └── modules/
│       ├── auth/          # TV1 – đăng nhập, RBAC
│       ├── profiles/      # TV1 – hồ sơ hoàn cảnh, upload
│       ├── verification/  # TV1 – xác minh hồ sơ
│       ├── finance/       # TV1 – thu chi, báo cáo
│       ├── campaigns/     # TV2 – chiến dịch
│       ├── donations/     # TV2 – tiền sandbox + hiện vật
│       ├── audit/         # TV2 – audit log dùng chung
│       └── rag/           # TV1 ingestion/search + TV2 chatbot
├── tests/
├── requirements.txt
└── requirements-dev.txt
```

Mỗi module khi triển khai gồm các file:

| File | Vai trò |
|------|---------|
| `models.py` | Model SQLAlchemy (kế thừa `app.core.db.Base`) |
| `schemas.py` | Schema Pydantic cho request/response |
| `service.py` | Nghiệp vụ; module khác **chỉ gọi qua service**, không truy cập bảng của nhau |
| `router.py` | `APIRouter`, gắn vào `app/main.py` với prefix `/api/v1/<module>` |

## Chạy trên máy

Yêu cầu: Python 3.11, Docker Desktop (đang chạy).

```bash
# 1. Ở gốc repo: tạo .env và bật database
cp .env.example .env
docker compose up -d db          # hoặc: docker-compose up -d db

# 2. Cài backend
cd backend
python -m venv .venv
# Windows (PowerShell): .venv\Scripts\Activate.ps1
# Windows (Git Bash):   source .venv/Scripts/activate
# macOS/Linux:          source .venv/bin/activate
pip install -r requirements-dev.txt

# 3. Chạy
uvicorn app.main:app --reload    # http://localhost:8000/docs
```

Kiểm tra: mở http://localhost:8000/health

- `200 {"status": "ok", "database": "ok"}` → API và database đều chạy.
- `503 {"status": "degraded", "database": "unavailable"}` → API chạy nhưng chưa kết nối được database (kiểm tra Docker và `DATABASE_URL` trong `.env`).

## Test

```bash
cd backend
pytest -q
```

Test hiện tại không cần database (giả lập kết nối).
