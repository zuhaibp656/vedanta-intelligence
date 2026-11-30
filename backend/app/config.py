"""Central configuration for Vedanta Saathi (Local-First -> Argolis Cloud Run)."""
from __future__ import annotations

import json
import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
# Load local .env if present (kept outside git/CitC with 600 permissions)
_ENV_FILE = BASE_DIR / ".env"
if _ENV_FILE.exists():
    for _line in _ENV_FILE.read_text(encoding="utf-8").splitlines():
        _line = _line.strip()
        if _line and not _line.startswith("#") and "=" in _line:
            _k, _v = _line.split("=", 1)
            os.environ.setdefault(_k.strip(), _v.strip().strip('"').strip("'"))

DATA_DIR = BASE_DIR / "data"
GENERATED_CACHE_DIR = DATA_DIR / "generated_cache"
SAMPLE_MEDIA_DIR = DATA_DIR / "sample_media"
DB_PATH = DATA_DIR / "vedanta_saathi.sqlite"
FRONTEND_DIST_DIR = BASE_DIR.parent / "frontend" / "dist"

GENERATED_CACHE_DIR.mkdir(parents=True, exist_ok=True)
SAMPLE_MEDIA_DIR.mkdir(parents=True, exist_ok=True)

JWT_SECRET = os.getenv("SAATHI_JWT_SECRET", "vedanta-saathi-local-dev-secret-change-in-prod")
JWT_ALGORITHM = "HS256"
JWT_EXPIRY_HOURS = int(os.getenv("SAATHI_JWT_EXPIRY_HOURS", "24"))

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")
GCP_PROJECT_ID = os.getenv("GCP_PROJECT_ID", "zuhaibp-ai")
GCP_REGION = os.getenv("GCP_REGION", "us-central1")
RUN_MODE = os.getenv("SAATHI_RUN_MODE", "local")  # local | cloud_run

SMTP_HOST = os.getenv("SAATHI_SMTP_HOST", "")
SMTP_PORT = int(os.getenv("SAATHI_SMTP_PORT", "587"))
SMTP_USER = os.getenv("SAATHI_SMTP_USER", "")
SMTP_PASS = os.getenv("SAATHI_SMTP_PASS", "")
SMTP_FROM = os.getenv("SAATHI_SMTP_FROM", "saathi-alerts@vedanta-demo.local")


def load_brand_config() -> dict:
    brand_file = DATA_DIR / "brand.json"
    if brand_file.exists():
        return json.loads(brand_file.read_text(encoding="utf-8"))
    return {"app_name": "Vedanta Intelligence (VI)", "short_name": "VI", "tagline": "Connected Mining Operations & Field AI"}
