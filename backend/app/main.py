from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.core import db, http_security
from app.core.config import get_settings
from app.core.errors import register_error_handlers

settings = get_settings()

app = FastAPI(title=settings.app_name, version="0.1.0")
register_error_handlers(app)

# Đăng ký TRƯỚC CORS → CORS bọc ngoài cùng, response 413 vẫn có header CORS để FE đọc được lỗi
http_security.install(app)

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


# Router các module, prefix /api/v1/<module>
from app.modules.auth.router import router as auth_router  # noqa: E402
from app.modules.campaigns.router import router as campaigns_router  # noqa: E402
from app.modules.donations.in_kind_router import router as in_kind_router  # noqa: E402
from app.modules.donations.router import router as donations_router  # noqa: E402
from app.modules.donations.sandbox import router as sandbox_router  # noqa: E402
from app.modules.finance.router import router as finance_router  # noqa: E402
from app.modules.profiles.router import router as profiles_router  # noqa: E402
from app.modules.rag.router import router as rag_router  # noqa: E402
from app.modules.verification.router import router as verification_router  # noqa: E402

app.include_router(auth_router, prefix="/api/v1/auth", tags=["auth"])
app.include_router(profiles_router, prefix="/api/v1/profiles", tags=["profiles"])
app.include_router(verification_router, prefix="/api/v1/verification", tags=["verification"])
app.include_router(campaigns_router, prefix="/api/v1/campaigns", tags=["campaigns"])
app.include_router(donations_router, prefix="/api/v1/donations", tags=["donations"])
app.include_router(in_kind_router, prefix="/api/v1/in-kind", tags=["in-kind"])
app.include_router(finance_router, prefix="/api/v1/finance", tags=["finance"])
app.include_router(rag_router, prefix="/api/v1/rag", tags=["rag"])
app.include_router(sandbox_router, prefix="/api/v1/sandbox", tags=["sandbox"])
