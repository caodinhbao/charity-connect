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

# 3. Tạo bảng
alembic upgrade head

# 4. Chạy
uvicorn app.main:app --reload    # http://localhost:8000/docs
```

Kiểm tra: mở http://localhost:8000/health

- `200 {"status": "ok", "database": "ok"}` → API và database đều chạy.
- `503 {"status": "degraded", "database": "unavailable"}` → API chạy nhưng chưa kết nối được database (kiểm tra Docker và `DATABASE_URL` trong `.env`).

## Migration (Alembic)

URL database lấy từ `DATABASE_URL` trong `.env`.

```bash
alembic upgrade head                              # cập nhật DB lên bản mới nhất
alembic downgrade -1                              # lùi 1 migration
alembic revision --autogenerate -m "add campaigns" # sinh migration từ model
alembic check                                     # báo lỗi nếu model đã đổi mà chưa có migration
```

Khi thêm model mới:
1. Viết model trong `app/modules/<module>/models.py` (kế thừa `Base`).
2. Thêm dòng import vào `app/models.py` — **quên bước này thì autogenerate không thấy bảng**.
3. `alembic revision --autogenerate -m "..."`, **đọc lại file sinh ra** (Alembic không tự sinh trigger, extension, xoá enum…), rồi `alembic upgrade head`.
4. Không sửa migration đã merge vào `main`; muốn đổi thì tạo migration mới.

Bảng hiện có:

| Bảng | Ghi chú |
|------|---------|
| `users` | Khung tối thiểu: email (duy nhất, không phân biệt hoa thường), password_hash, full_name, phone, role (`user`/`admin`), is_active. TV1 bổ sung cột khi làm B04 |
| `audit_logs` | Chỉ thêm: trigger trong DB chặn UPDATE/DELETE/TRUNCATE. `actor_id` NULL = hệ thống |

Extension `vector` (pgvector) được bật sẵn cho module RAG.

## Test

```bash
cd backend
pytest -q
```

- Test đánh dấu `db` chạy trên database riêng `charity_connect_test` (tự xoá và tạo lại mỗi lần chạy, không đụng dữ liệu dev). Đổi bằng biến `TEST_DATABASE_URL` nếu cần.
- Nếu Postgres không chạy, các test này tự **skip**; chỉ chạy test không cần DB: `pytest -m "not db"`.
