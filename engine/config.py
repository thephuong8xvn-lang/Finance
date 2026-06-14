"""Cấu hình engine — đọc từ .env (KHÔNG hardcode secret)."""
from __future__ import annotations

import os
import sys

from dotenv import load_dotenv

# vnstock in banner tiếng Việt + emoji → Windows console cp1252 sẽ crash.
# Ép stdout/stderr sang UTF-8 ngay khi import config (mọi script đều import nó).
for _stream in (sys.stdout, sys.stderr):
    try:
        _stream.reconfigure(encoding="utf-8", errors="replace")
    except (AttributeError, ValueError):
        pass

load_dotenv()

SUPABASE_URL = os.getenv("SUPABASE_URL", "").rstrip("/")
SUPABASE_SERVICE_ROLE_KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "")
SUPABASE_ACCESS_TOKEN = os.getenv("SUPABASE_ACCESS_TOKEN", "")  # Management API (DDL)
SUPABASE_PROJECT_REF = os.getenv("SUPABASE_PROJECT_REF", "")
DATA_SOURCE = os.getenv("DATA_SOURCE", "VCI").upper()

# Map mã sàn của nguồn (vnstock) -> code trong bảng exchanges
EXCHANGE_MAP = {
    "HSX": "HOSE",
    "HOSE": "HOSE",
    "HNX": "HNX",
    "UPCOM": "UPCOM",
    "UPCoM": "UPCOM",
}


def require_credentials() -> None:
    """Dừng sớm với thông báo rõ nếu thiếu cấu hình."""
    missing = []
    if not SUPABASE_URL:
        missing.append("SUPABASE_URL")
    if not SUPABASE_SERVICE_ROLE_KEY:
        missing.append("SUPABASE_SERVICE_ROLE_KEY")
    if missing:
        sys.exit(
            "Thiếu biến môi trường: "
            + ", ".join(missing)
            + ". Hãy tạo file .env (xem .env.example)."
        )
