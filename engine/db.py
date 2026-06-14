"""Ghi dữ liệu thị trường vào Supabase qua PostgREST bằng service_role key.

- Upsert idempotent theo PK (Prefer: resolution=merge-duplicates).
- service_role bypass RLS (chỉ chạy ở backend).
- Chia lô (batch) để tránh payload quá lớn.
"""
from __future__ import annotations

import json
from typing import Any, Iterable

import requests

import config

_TIMEOUT = 60
_BATCH = 500


def _headers() -> dict[str, str]:
    key = config.SUPABASE_SERVICE_ROLE_KEY
    return {
        "apikey": key,
        "Authorization": f"Bearer {key}",
        "Content-Type": "application/json",
        # merge-duplicates = UPSERT theo on_conflict; minimal = không trả body
        "Prefer": "resolution=merge-duplicates,return=minimal",
    }


def _chunks(rows: list[dict], size: int) -> Iterable[list[dict]]:
    for i in range(0, len(rows), size):
        yield rows[i : i + size]


def _normalize_keys(rows: list[dict]) -> list[dict]:
    """PostgREST bulk yêu cầu mọi object cùng tập key → bù None cho key thiếu."""
    all_keys: set[str] = set()
    for r in rows:
        all_keys.update(r.keys())
    return [{k: r.get(k) for k in all_keys} for r in rows]


def upsert(table: str, rows: list[dict[str, Any]], on_conflict: str) -> int:
    """Upsert danh sách row vào `table`. Trả về số row đã gửi."""
    if not rows:
        return 0
    rows = _normalize_keys(rows)
    url = f"{config.SUPABASE_URL}/rest/v1/{table}?on_conflict={on_conflict}"
    sent = 0
    for chunk in _chunks(rows, _BATCH):
        resp = requests.post(url, headers=_headers(), data=json.dumps(chunk), timeout=_TIMEOUT)
        if resp.status_code >= 300:
            raise RuntimeError(
                f"Upsert {table} lỗi {resp.status_code}: {resp.text[:500]}"
            )
        sent += len(chunk)
    return sent


def rpc(func: str, args: dict | None = None):
    """Gọi Postgres function qua PostgREST RPC (service_role)."""
    url = f"{config.SUPABASE_URL}/rest/v1/rpc/{func}"
    resp = requests.post(url, headers=_headers(), data=json.dumps(args or {}), timeout=_TIMEOUT)
    if resp.status_code >= 300:
        raise RuntimeError(f"RPC {func} lỗi {resp.status_code}: {resp.text[:300]}")
    return resp.json() if resp.text else None


def patch(table: str, where: str, values: dict) -> None:
    """UPDATE qua PostgREST (service_role). `where` là filter PostgREST, vd id=eq.<uuid>."""
    url = f"{config.SUPABASE_URL}/rest/v1/{table}?{where}"
    headers = _headers() | {"Prefer": "return=minimal"}
    resp = requests.patch(url, headers=headers, data=json.dumps(values), timeout=_TIMEOUT)
    if resp.status_code >= 300:
        raise RuntimeError(f"Patch {table} lỗi {resp.status_code}: {resp.text[:300]}")


def fetch(table: str, params: str = "") -> list[dict]:
    """GET đơn giản (cho kiểm tra/verify)."""
    url = f"{config.SUPABASE_URL}/rest/v1/{table}"
    if params:
        url += f"?{params}"
    resp = requests.get(url, headers=_headers(), timeout=_TIMEOUT)
    resp.raise_for_status()
    return resp.json()


def fetch_all(table: str, params: str = "", page: int = 1000) -> list[dict]:
    """GET có phân trang (PostgREST giới hạn ~1000 row/lần) qua Range header."""
    url = f"{config.SUPABASE_URL}/rest/v1/{table}"
    if params:
        url += f"?{params}"
    out: list[dict] = []
    start = 0
    while True:
        headers = _headers() | {"Range-Unit": "items", "Range": f"{start}-{start + page - 1}"}
        resp = requests.get(url, headers=headers, timeout=_TIMEOUT)
        resp.raise_for_status()
        batch = resp.json()
        out.extend(batch)
        if len(batch) < page:
            break
        start += page
    return out


def count(table: str) -> int:
    """Đếm số row của một bảng."""
    url = f"{config.SUPABASE_URL}/rest/v1/{table}?select=*"
    headers = _headers() | {"Prefer": "count=exact", "Range": "0-0"}
    resp = requests.get(url, headers=headers, timeout=_TIMEOUT)
    resp.raise_for_status()
    # Content-Range: 0-0/1234
    cr = resp.headers.get("Content-Range", "*/0")
    return int(cr.split("/")[-1]) if "/" in cr else 0
