# Backend – FastAPI (TV2)

Sẽ khởi tạo ở Ngày 5 tuần 1. Cấu trúc module dự kiến (Modular Monolith):

```
backend/app/
├── main.py
├── core/          # config, db, security
└── modules/
    ├── auth/          # đăng nhập, RBAC
    ├── profiles/      # hồ sơ hoàn cảnh, upload
    ├── verification/  # xác minh hồ sơ
    ├── campaigns/
    ├── donations/     # tiền sandbox + hiện vật
    ├── finance/       # thu chi, báo cáo
    ├── rag/           # ingestion, search, chatbot
    └── audit/
```

```bash
python -m venv .venv && source .venv/bin/activate
pip install fastapi uvicorn[standard] sqlalchemy alembic psycopg[binary] pgvector
uvicorn app.main:app --reload   # http://localhost:8000/docs
```
