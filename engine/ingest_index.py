"""Nạp lịch sử chỉ số (VN-Index...) -> bảng `index_history` (benchmark).

Khác price_history: giá trị chỉ số là ĐIỂM SỐ → KHÔNG nhân 1000.

Dùng:
    python ingest_index.py                 # VNINDEX, 6 năm
    python ingest_index.py --codes VNINDEX,VN30 --years 6
"""
from __future__ import annotations

import argparse
from datetime import date, timedelta

import config
import db


def _fetch(code: str, start: date, end: date) -> list[dict]:
    from vnstock.api.quote import Quote

    df = Quote(symbol=code, source=config.DATA_SOURCE, show_log=False).history(
        start=start.isoformat(), end=end.isoformat(), interval="1D"
    )
    if df is None or len(df) == 0:
        return []
    cols = {c.lower(): c for c in df.columns}
    ct = cols.get("time") or cols.get("date")
    rows = []
    for _, r in df.iterrows():
        d = r[ct]
        d = d.date() if hasattr(d, "date") else date.fromisoformat(str(d)[:10])

        def num(key):
            c = cols.get(key)
            if not c or r[c] is None:
                return None
            try:
                return round(float(r[c]), 2)
            except (TypeError, ValueError):
                return None

        rows.append({
            "index_code": code,
            "date": d.isoformat(),
            "open": num("open"), "high": num("high"), "low": num("low"),
            "close": num("close"),
            "volume": int(r[cols["volume"]]) if "volume" in cols and r[cols["volume"]] is not None else None,
        })
    return rows


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--codes", default="VNINDEX")
    ap.add_argument("--years", type=int, default=6)
    args = ap.parse_args()

    config.require_credentials()
    end = date.today()
    start = end - timedelta(days=int(args.years * 365.25))
    for code in [c.strip().upper() for c in args.codes.split(",") if c.strip()]:
        rows = _fetch(code, start, end)
        sent = db.upsert("index_history", rows, on_conflict="index_code,date")
        print(f"[index] {code}: {sent} phiên ({start} -> {end})")
    print(f"[index] tổng row index_history: {db.count('index_history')}")


if __name__ == "__main__":
    main()
