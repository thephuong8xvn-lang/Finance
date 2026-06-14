"""Tính chỉ báo cho các mã -> bảng `indicators` (upsert idempotent).

Đọc giá từ `price_history` (đã ingest), tính bằng adj_close, ghi long-format.

Dùng:
    python compute_indicators.py --group VN30
    python compute_indicators.py --symbols HPG,FPT
    python compute_indicators.py            # toàn bộ mã có giá trong DB
"""
from __future__ import annotations

import argparse
import time

import pandas as pd

import config
import db
import indicators
from data_sources import get_data_source


def _exchange_limits() -> dict[str, float]:
    rows = db.fetch("exchanges", "select=code,price_limit_pct")
    return {r["code"]: float(r["price_limit_pct"]) for r in rows}


def _symbol_exchange() -> dict[str, str]:
    rows = db.fetch_all("symbols", "select=symbol,exchange_code")
    return {r["symbol"]: r["exchange_code"] for r in rows}


def _resolve_symbols(args) -> list[str]:
    if args.symbols:
        return [s.strip().upper() for s in args.symbols.split(",") if s.strip()]
    if args.group:
        syms = get_data_source().group_symbols(args.group)
        if syms:
            return syms
    # mã có dữ liệu giá trong DB
    rows = db.fetch_all("price_history", "select=symbol&order=symbol")
    return sorted({r["symbol"] for r in rows})


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--group", help="Nhóm chỉ số, vd VN30")
    ap.add_argument("--symbols", help="Danh sách mã, phân tách bằng dấu phẩy")
    args = ap.parse_args()

    config.require_credentials()
    limits = _exchange_limits()
    sym_exch = _symbol_exchange()
    symbols = _resolve_symbols(args)
    print(f"[indicators] {len(symbols)} mã")

    total = 0
    failed: list[str] = []
    for i, sym in enumerate(symbols, 1):
        try:
            rows = db.fetch_all(
                "price_history",
                f"select=date,high,low,close,adj_close,volume&symbol=eq.{sym}&order=date",
            )
            if len(rows) < 20:
                print(f"  [{i}/{len(symbols)}] {sym}: bỏ qua ({len(rows)} phiên < 20)")
                continue
            df = pd.DataFrame(rows)
            limit_pct = limits.get(sym_exch.get(sym, ""), 7.0)
            ind = indicators.compute(df, limit_pct)
            payload = [
                {"symbol": sym, "date": r.date, "indicator_code": r.indicator_code, "value": r.value}
                for r in ind.itertuples(index=False)
            ]
            sent = db.upsert("indicators", payload, on_conflict="symbol,date,indicator_code")
            total += sent
            print(f"  [{i}/{len(symbols)}] {sym}: {sent} giá trị chỉ báo")
        except Exception as e:  # noqa: BLE001
            failed.append(sym)
            print(f"  [{i}/{len(symbols)}] {sym}: LỖI {e}")
        time.sleep(0.1)

    print(f"[indicators] xong: {total} giá trị; lỗi {len(failed)} mã: {failed[:20]}")
    print(f"[indicators] tổng row indicators trong DB: {db.count('indicators')}")


if __name__ == "__main__":
    main()
