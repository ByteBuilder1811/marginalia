"""Environment configuration. Secret values are read here and never returned by the API."""
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PIPELINE_VERSION = "1.0.0"


def db_path() -> Path:
    return Path(os.getenv("CT_DB_PATH") or ROOT / "var" / "marginalia.db")


def upload_dir() -> Path:
    return db_path().parent / "uploads"


def stage_delay() -> float:
    return int(os.getenv("CT_STAGE_DELAY_MS", "400")) / 1000


def llm_model() -> str:
    return os.getenv("CT_LLM_MODEL", "claude-opus-5-5")


def llm_configured() -> bool:
    return bool(os.getenv("ANTHROPIC_API_KEY"))


def public_demo() -> bool:
    return os.getenv("CT_PUBLIC_DEMO") == "1"


def llm_enabled() -> bool:
    # Anonymous visitors must never be able to spend API credit.
    return not public_demo() and llm_configured() and os.getenv("CT_LLM_ENABLED") == "1"


def langfuse_configured() -> bool:
    return bool(os.getenv("LANGFUSE_PUBLIC_KEY") and os.getenv("LANGFUSE_SECRET_KEY"))
