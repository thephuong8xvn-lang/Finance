"""Step P3.2 — Nhận diện chế độ thị trường (market regime) bằng LUẬT MINH BẠCH.

Phân loại mỗi phiên từ:
- trend: VN-Index vs MA50/MA200 (close>MA50>MA200 → up; close<MA50<MA200 → down; else side).
- volatility: độ lệch chuẩn lợi suất 20 phiên (annualized) ≥ ngưỡng → high.
- breadth: % mã active có close > MA50 (1 truy vấn aggregate).

KHÔNG dùng black-box. Ghi `market_regimes` (upsert theo date). Chạy trong run EOD
trước generate_signals.

Dùng:
    python detect_regime.py            # backfill 300 phiên gần nhất
    python detect_regime.py --days 500
"""
from __future__ import annotations

import argparse
import math

import numpy as np
import pandas as pd

import apply_migration as mgmt
import config
import db

VOL_THRESH_PCT = 20.0        # ngưỡng vol annualized phân biệt high/low
TRADING_DAYS = 252

_TREND_VI = {"up": "Tăng", "down": "Giảm", "side": "Đi ngang"}
_VOL_VI = {"high": "biến động cao", "low": "biến động thấp"}


def _vnindex() -> pd.DataFrame:
    rows = mgmt.run_sql(
        "select date::text as date, close from index_history "
        "where index_code='VNINDEX' order by date"
    ) or []
    df = pd.DataFrame(rows)
    df["close"] = df["close"].astype(float)
    df = df.set_index("date").sort_index()
    df["ma50"] = df["close"].rolling(50).mean()
    df["ma200"] = df["close"].rolling(200).mean()
    ret = df["close"].pct_change()
    df["vol_ann"] = ret.rolling(20).std() * math.sqrt(TRADING_DAYS) * 100
    return df


def _breadth(since: str) -> dict[str, float]:
    """% mã active có close > MA50 mỗi phiên (1 truy vấn server-side)."""
    rows = mgmt.run_sql(
        "select p.date::text as date, "
        "round(100.0 * count(*) filter (where p.close > i.value) / nullif(count(*),0), 2) as breadth "
        "from price_history p "
        "join indicators i on i.symbol=p.symbol and i.date=p.date and i.indicator_code='MA50' "
        f"where p.date >= '{since}' group by p.date"
    ) or []
    return {r["date"]: (float(r["breadth"]) if r["breadth"] is not None else None) for r in rows}


def _classify(close, ma50, ma200, vol_ann) -> tuple[str, str]:
    if None in (ma50, ma200) or np.isnan(ma50) or np.isnan(ma200):
        trend = "side"
    elif close > ma200 and close > ma50 and ma50 >= ma200:
        trend = "up"
    elif close < ma200 and close < ma50 and ma50 <= ma200:
        trend = "down"
    else:
        trend = "side"
    vol = "high" if (vol_ann is not None and not np.isnan(vol_ann) and vol_ann >= VOL_THRESH_PCT) else "low"
    return trend, vol


def main() -> None:
    config.require_credentials()
    ap = argparse.ArgumentParser()
    ap.add_argument("--days", type=int, default=300, help="số phiên gần nhất để ghi")
    args = ap.parse_args()

    df = _vnindex()
    if df.empty:
        print("[regime] không có dữ liệu VN-Index.")
        return
    tail = df.tail(args.days)
    since = str(tail.index[0])
    breadth = _breadth(since)
    print(f"[regime] {len(tail)} phiên từ {since} | breadth {len(breadth)} ngày")

    rows = []
    for d, r in tail.iterrows():
        close = float(r["close"])
        ma50 = None if pd.isna(r["ma50"]) else float(r["ma50"])
        ma200 = None if pd.isna(r["ma200"]) else float(r["ma200"])
        vol_ann = None if pd.isna(r["vol_ann"]) else round(float(r["vol_ann"]), 2)
        trend, vol = _classify(close, ma50, ma200, vol_ann)
        vs_ma200 = round((close / ma200 - 1) * 100, 2) if ma200 else None
        br = breadth.get(d)
        regime = f"{_TREND_VI[trend]} · {_VOL_VI[vol]}"
        note = (
            f"VN-Index {('%+.1f' % vs_ma200) + '%' if vs_ma200 is not None else '—'} so MA200"
            + (f", độ rộng {br:.0f}% mã > MA50" if br is not None else "")
            + (f", vol {vol_ann:.0f}%/năm" if vol_ann is not None else "")
        )
        rows.append({
            "date": d, "trend": trend, "volatility": vol, "regime": regime,
            "breadth_pct": br, "vnindex_close": round(close, 2),
            "vnindex_ma50": round(ma50, 2) if ma50 else None,
            "vnindex_ma200": round(ma200, 2) if ma200 else None,
            "vnindex_vs_ma200_pct": vs_ma200, "vol_annualized_pct": vol_ann,
            "note": note,
        })

    sent = db.upsert("market_regimes", rows, on_conflict="date")
    last = rows[-1]
    print(f"[regime] upsert {sent} phiên. Mới nhất {last['date']}: {last['regime']} "
          f"(trend={last['trend']}, breadth={last['breadth_pct']}%)")


if __name__ == "__main__":
    main()
