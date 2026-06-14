"""Nạp lịch sử OHLCV (đã điều chỉnh) -> bảng `price_history` (upsert idempotent).

Dùng:
    # Backfill 5 năm cho nhóm VN30
    python ingest_prices.py --group VN30 --years 5

    # Backfill cho danh sách mã cụ thể
    python ingest_prices.py --symbols VNM,HPG,SSI --years 3

    # Cập nhật EOD (mặc định 7 ngày gần nhất) cho mọi mã đang active trong DB
    python ingest_prices.py --eod

    # EOD chỉ cho VN30
    python ingest_prices.py --eod --group VN30
"""
from __future__ import annotations

import argparse
import time
from datetime import date, timedelta

import config
import db
from data_sources import get_data_source


def _resolve_symbols(src, args) -> list[str]:
    if args.symbols:
        return [s.strip().upper() for s in args.symbols.split(",") if s.strip()]
    if args.group:
        syms = src.group_symbols(args.group)
        if syms:
            return syms
        print(f"[prices] nhóm {args.group} rỗng từ nguồn, fallback sang DB")
    # lấy từ DB (mã active) — fetch_all để KHÔNG bị giới hạn 1000 dòng của PostgREST
    params = "select=symbol&is_active=eq.true&order=symbol"
    return [r["symbol"] for r in db.fetch_all("symbols", params)]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--group", help="Nhóm chỉ số, vd VN30")
    ap.add_argument("--symbols", help="Danh sách mã, phân tách bằng dấu phẩy")
    ap.add_argument("--years", type=int, default=5, help="Số năm backfill")
    ap.add_argument("--eod", action="store_true", help="Chế độ cập nhật EOD gần đây")
    ap.add_argument("--eod-days", type=int, default=7, help="Số ngày EOD nạp lại")
    ap.add_argument("--throttle", type=float, default=0.4,
                    help="Giây nghỉ giữa mỗi mã (nguồn guest cap 20 req/phút -> dùng ~3.2 khi nạp toàn bộ)")
    ap.add_argument("--skip-existing-date",
                    help="Bỏ qua mã đã có giá ngày YYYY-MM-DD (để resume khi bị ngắt giữa chừng)")
    args = ap.parse_args()

    config.require_credentials()
    src = get_data_source()

    end = date.today()
    if args.eod:
        start = end - timedelta(days=args.eod_days)
        mode = f"EOD {args.eod_days} ngày"
    else:
        start = end - timedelta(days=int(args.years * 365.25))
        mode = f"backfill {args.years} năm"

    symbols = _resolve_symbols(src, args)

    # Resume: bỏ qua mã đã có giá ở ngày chỉ định (tránh nạp lại khi bị rate-limit ngắt).
    if args.skip_existing_date:
        have = {r["symbol"] for r in db.fetch_all(
            "price_history", f"select=symbol&date=eq.{args.skip_existing_date}")}
        before = len(symbols)
        symbols = [s for s in symbols if s not in have]
        print(f"[prices] resume: bỏ qua {before - len(symbols)} mã đã có ngày {args.skip_existing_date}")

    print(f"[prices] nguồn={src.name} | {mode} | {len(symbols)} mã | {start} -> {end} | throttle={args.throttle}s")

    total_bars = 0
    failed: list[str] = []
    for i, sym in enumerate(symbols, 1):
        try:
            bars = src.get_history(sym, start, end)
            rows = [b.to_row() for b in bars]
            sent = db.upsert("price_history", rows, on_conflict="symbol,date")
            total_bars += sent
            print(f"  [{i}/{len(symbols)}] {sym}: {sent} phiên")
        except Exception as e:  # noqa: BLE001
            failed.append(sym)
            print(f"  [{i}/{len(symbols)}] {sym}: LỖI {e}")
        time.sleep(args.throttle)  # tôn trọng rate-limit nguồn

    print(f"[prices] xong: {total_bars} phiên đã upsert; lỗi {len(failed)} mã: {failed[:20]}")
    print(f"[prices] tổng row price_history trong DB: {db.count('price_history')}")


if __name__ == "__main__":
    main()
