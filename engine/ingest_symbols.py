"""Nạp danh sách mã cổ phiếu -> bảng `symbols` (upsert idempotent).

Dùng:
    python ingest_symbols.py
"""
from __future__ import annotations

import config
import db
from data_sources import get_data_source


def main() -> None:
    config.require_credentials()
    src = get_data_source()
    print(f"[symbols] nguồn = {src.name}")

    symbols = src.list_symbols()
    print(f"[symbols] lấy được {len(symbols)} mã từ nguồn")

    rows = [s.to_row() for s in symbols]
    n = db.upsert("symbols", rows, on_conflict="symbol")
    print(f"[symbols] upsert {n} mã -> Supabase")
    print(f"[symbols] tổng số mã trong DB: {db.count('symbols')}")


if __name__ == "__main__":
    main()
