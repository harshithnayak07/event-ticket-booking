"""Backend settings loaded from the environment."""

from pathlib import Path
from typing import Literal

from pydantic import Field, PostgresDsn, SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

ENV_FILE = Path(__file__).resolve().parents[2] / ".env"


class Settings(BaseSettings):
    """Validate local dotenv settings and environment overrides."""

    model_config = SettingsConfigDict(
        env_file=ENV_FILE,
        env_file_encoding="utf-8",
        hide_input_in_errors=True,
    )

    database_url: PostgresDsn | None = Field(default=None, repr=False, exclude=True)
    test_database_url: PostgresDsn | None = Field(default=None, repr=False, exclude=True)
    jwt_secret_key: SecretStr = Field(min_length=32, exclude=True)
    jwt_algorithm: Literal["HS256"] = "HS256"
    jwt_access_token_expire_minutes: int = Field(default=30, gt=0)

    @field_validator("database_url", "test_database_url", mode="before")
    @classmethod
    def allow_unconfigured_database(cls, value: object) -> object:
        if isinstance(value, str) and not value.strip():
            return None
        return value

    @field_validator("database_url", "test_database_url")
    @classmethod
    def validate_database_url(cls, value: PostgresDsn | None) -> PostgresDsn | None:
        if value is not None and (
            value.scheme != "postgresql+psycopg" or not (value.path or "").strip("/")
        ):
            raise ValueError("Use a postgresql+psycopg URL with a database name.")
        return value

    @field_validator("jwt_secret_key")
    @classmethod
    def validate_secret(cls, value: SecretStr) -> SecretStr:
        if len(value.get_secret_value().strip()) < 32:
            raise ValueError("Use a JWT secret with at least 32 non-padding characters.")
        return value
