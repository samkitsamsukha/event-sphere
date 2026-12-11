from functools import lru_cache
from pathlib import Path

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    database_url: str
    jwt_secret_key: str = Field(min_length=32)
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 60
    recommendation_interaction_view_weight: float = 1.0
    recommendation_interaction_click_weight: float = 2.0
    recommendation_interaction_like_weight: float = 4.0
    recommendation_interaction_save_weight: float = 6.0
    recommendation_interaction_register_weight: float = 8.0
    recommendation_time_decay_lambda: float = 0.05
    recommendation_semantic_weight: float = 0.5
    recommendation_interest_weight: float = 0.2
    recommendation_behavior_weight: float = 0.2
    recommendation_popularity_weight: float = 0.05
    recommendation_recency_weight: float = 0.05
    recommendation_candidate_limit: int = 100
    environment: str = "production"
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    log_level: str = "INFO"
    db_pool_size: int = Field(default=10, ge=1)
    db_max_overflow: int = Field(default=20, ge=0)

    model_config = SettingsConfigDict(
        env_file=BACKEND_ROOT / ".env",
        case_sensitive=False,
        extra="ignore",
    )

    @field_validator("cors_origins")
    @classmethod
    def reject_wildcard_cors(cls, value: str) -> str:
        if "*" in value:
            raise ValueError("Wildcard CORS origins are not allowed")
        return value

    @model_validator(mode="after")
    def validate_production(self) -> "Settings":
        """Fail fast instead of silently running production with dev defaults."""
        if self.environment.lower() not in {"production", "prod"}:
            return self

        origins = [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]
        if not origins:
            raise ValueError("CORS_ORIGINS must be set in production")
        if any("localhost" in origin or "127.0.0.1" in origin for origin in origins):
            raise ValueError("CORS_ORIGINS must list public HTTPS origins in production")
        if self.jwt_secret_key.lower().startswith(("change-this", "replace-with")):
            raise ValueError("JWT_SECRET_KEY must not be a placeholder in production")
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
