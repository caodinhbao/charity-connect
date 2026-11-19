from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.core import db
from app.core.config import get_settings
from app.core.errors import register_error_handlers

settings = get_settings()

app = FastAPI(title=settings.app_name, version="0.1.0")
register_error_handlers(app)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health", tags=["system"])
def health() -> JSONResponse:
    """Kiểm tra API còn sống và kết nối được database."""
    db_ok = db.check_db()
    return JSONResponse(
        status_code=200 if db_ok else 503,
        content={
            "status": "ok" if db_ok else "degraded",
            "database": "ok" if db_ok else "unavailable",
        },
    )


# Router của các module sẽ được gắn tại đây khi làm từng task, ví dụ:
# from app.modules.campaigns.router import router as campaigns_router
# app.include_router(campaigns_router, prefix="/api/v1/campaigns", tags=["campaigns"])
