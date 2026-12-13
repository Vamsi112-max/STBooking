from functools import lru_cache

from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    database_url: str = "sqlite:///./booking.db"
    jwt_secret: str = "dev-secret-change-me"
    jwt_algorithm: str = "HS256"
    access_token_minutes: int = 60

    openrouter_api_key: str = ""
    openrouter_model: str = "openai/gpt-4o-mini"
    openrouter_base_url: str = "https://openrouter.ai/api/v1"

    hold_ttl_minutes: int = 5
    sweeper_interval_seconds: int = 30

    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from: str = "noreply@ticketpulse.dev"

    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173,https://stbbooking.vercel.app,https://stbboking.vercel.app"

    model_config = {"env_file": ".env", "env_prefix": "BOOKING_"}


@lru_cache
def get_settings() -> Settings:
    return Settings()
