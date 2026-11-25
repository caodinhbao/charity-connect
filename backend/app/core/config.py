"""Cấu hình ứng dụng, đọc từ biến môi trường hoặc file `.env`."""

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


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

    jwt_secret: str = "change-me"
    jwt_expire_minutes: int = 60

    # Chuỗi phân tách bằng dấu phẩy, ví dụ: "http://localhost:3000,http://127.0.0.1:3000"
    cors_origins: str = "http://localhost:3000"

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
