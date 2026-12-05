"""Cấu hình ứng dụng, đọc từ biến môi trường hoặc file `.env`."""

from functools import lru_cache

from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

INSECURE_JWT_SECRETS = {"", "change-me", "secret", "changeme"}


class Settings(BaseSettings):
    # `.env` ở gốc repo (chạy từ backend/) hoặc ngay trong backend/
    model_config = SettingsConfigDict(
        env_file=("../.env", ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "CharityConnect API"
    environment: str = "development"

    database_url: str = (
        "postgresql+psycopg://charity:charity_dev@localhost:5432/charity_connect"
    )

    # Số reverse proxy đứng trước backend (Render = 1). 0 = không tin X-Forwarded-For.
    trusted_proxy_hops: int = 0

    jwt_secret: str = "change-me"
    jwt_expire_minutes: int = 60
    # Chống dò mật khẩu (F03): sai quá N lần cho cùng email từ cùng IP → khoá tạm M phút
    login_max_failures: int = 5
    login_lockout_minutes: int = 15

    # Chuỗi phân tách bằng dấu phẩy, ví dụ: "http://localhost:3000,http://127.0.0.1:3000"
    cors_origins: str = "http://localhost:3000"

    # Thư mục lưu file upload (minh chứng hồ sơ, chứng từ…). KHÔNG phục vụ tĩnh:
    # file chỉ tải về qua API có kiểm tra quyền.
    upload_dir: str = "uploads"
    # Có giá trị → lưu file lên Cloudinary (kiểu authenticated, không có link công khai).
    # Dạng: cloudinary://<api_key>:<api_secret>@<cloud_name>. Trống → lưu ổ đĩa UPLOAD_DIR.
    cloudinary_url: str = ""
    cloudinary_folder: str = "charity-connect"
    max_upload_mb: int = 5
    # Request lớn hơn mức này bị từ chối (413) trước khi đọc body – chặn upload khổng lồ
    # làm đầy ổ đĩa tạm. Mỗi request chỉ có 1 file + vài trường form.
    max_request_mb: int = 6

    # Khoá ký HMAC callback thanh toán (NFR-SEC-04). Sandbox và backend dùng chung khoá này.
    payment_webhook_secret: str = "change-me"
    # Trang FE nhận người dùng sau khi thanh toán sandbox: <frontend_url>/donations/<id>/result
    frontend_url: str = "http://localhost:3000"

    # --- Chatbot RAG (E01–E03) – Google Gemini ---
    # Không có LLM_API_KEY: vẫn chạy được (embedding cục bộ + câu trả lời trích nguyên văn nguồn)
    llm_api_key: str = ""
    llm_model: str = "gemini-2.5-flash"
    embedding_model: str = "gemini-embedding-001"
    llm_timeout_seconds: int = 30
    # Ngưỡng điểm tương đồng (cosine) – dưới ngưỡng coi như không có nguồn (FR-CHAT-04).
    # Để trống → dùng mặc định theo loại embedding.
    rag_min_score: float | None = None
    chat_rate_limit_per_minute: int = 10

    # Hướng dẫn gửi hiện vật (UC07 bước 4) – hiện cho nhà hảo tâm sau khi cam kết
    in_kind_dropoff_address: str = "Điểm tiếp nhận CharityConnect (Admin sẽ liên hệ xác nhận địa chỉ)"

    @field_validator("database_url")
    @classmethod
    def _psycopg_driver(cls, v: str) -> str:
        # Render/Heroku… cho dạng postgres:// hoặc postgresql:// → dùng driver psycopg 3
        for prefix in ("postgres://", "postgresql://"):
            if v.startswith(prefix):
                return "postgresql+psycopg://" + v[len(prefix):]
        return v

    @field_validator("llm_model", "embedding_model", "rag_min_score", mode="before")
    @classmethod
    def _blank_is_default(cls, v, info):
        # Biến môi trường để trống (vd. "LLM_MODEL=") → dùng giá trị mặc định
        if isinstance(v, str) and not v.strip():
            return cls.model_fields[info.field_name].default
        return v

    @model_validator(mode="after")
    def _require_real_secret_in_production(self) -> "Settings":
        if self.environment != "production":
            return self
        for name in ("jwt_secret", "payment_webhook_secret"):
            value = getattr(self, name)
            if value in INSECURE_JWT_SECRETS or len(value) < 32:
                raise ValueError(
                    f"{name.upper()} phải là chuỗi ngẫu nhiên ≥ 32 ký tự khi ENVIRONMENT=production"
                )
        return self

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
