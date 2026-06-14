r"""Áp migration SQL lên Supabase qua Management API.

Dùng:
    python apply_migration.py ..\Supabase\migrations\<file>.sql [<file2>.sql ...]

Lưu ý: Management API sau Cloudflare chặn UA mặc định của Python
(403 error 1010) → bắt buộc giả UA curl.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import requests

import config

_TIMEOUT = 120


def run_sql(sql: str) -> object:
    if not config.SUPABASE_ACCESS_TOKEN or not config.SUPABASE_PROJECT_REF:
        sys.exit("Thiếu SUPABASE_ACCESS_TOKEN / SUPABASE_PROJECT_REF trong .env")
    url = (
        "https://api.supabase.com/v1/projects/"
        f"{config.SUPABASE_PROJECT_REF}/database/query"
    )
    resp = requests.post(
        url,
        headers={
            "Authorization": f"Bearer {config.SUPABASE_ACCESS_TOKEN}",
            "Content-Type": "application/json",
            "User-Agent": "curl/8.4.0",  # Cloudflare chặn UA python
        },
        data=json.dumps({"query": sql}),
        timeout=_TIMEOUT,
    )
    if resp.status_code >= 300:
        raise RuntimeError(f"SQL lỗi {resp.status_code}: {resp.text[:800]}")
    return resp.json() if resp.text else None


def main() -> None:
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    for arg in sys.argv[1:]:
        path = Path(arg)
        if not path.exists():
            sys.exit(f"Không thấy file: {path}")
        sql = path.read_text(encoding="utf-8")
        print(f"[migrate] áp {path.name} ({len(sql)} ký tự)...")
        run_sql(sql)
        print(f"[migrate] OK: {path.name}")


if __name__ == "__main__":
    main()
