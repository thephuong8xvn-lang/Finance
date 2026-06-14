"""Step P3.4 — Sinh dự báo từ model ML ĐÃ VALIDATED + backfill kết quả thực.

- CHỈ model status='validated' mới được sinh prediction (gác model experimental).
- Dự báo cho phiên EOD mới nhất trên universe của model → ml_predictions.
- Backfill realized_outcome cho dự báo đã đủ `horizon` phiên (theo dõi độ chính xác thực).

Dùng:
    python ml_predict.py                 # mọi model validated, phiên mới nhất
"""
from __future__ import annotations

import argparse
from collections import defaultdict
from pathlib import Path

import joblib

import apply_migration as mgmt
import config
import db
import ml_features as mf
from data_sources import get_data_source

MODELS_DIR = Path(__file__).resolve().parent / "models"


def _latest_date() -> str:
    return mgmt.run_sql("select max(date)::text as d from price_history")[0]["d"]


def _predict_model(model_row: dict, asof: str) -> int:
    mid = model_row["id"]
    path = MODELS_DIR / f"{mid}.joblib"
    if not path.exists():
        print(f"[predict] model {mid[:8]}: THIẾU file {path.name} — bỏ qua")
        return 0
    bundle = joblib.load(path)
    model, feats, horizon = bundle["model"], bundle["features"], bundle["horizon"]
    symbols = get_data_source().group_symbols(model_row["universe"])
    df = mf.build_dataset(symbols, horizon, asof=asof)
    if df.empty:
        return 0
    # chỉ lấy phiên mới nhất mỗi mã, đủ feature
    latest = df.sort_values("date").groupby("symbol").tail(1)
    latest = latest.dropna(subset=feats)
    if latest.empty:
        return 0
    scores = model.predict_proba(latest[feats])[:, 1]
    rows = []
    for (_, r), s in zip(latest.iterrows(), scores):
        rows.append({
            "model_id": mid, "symbol": r["symbol"], "date": r["date"],
            "horizon": horizon, "pred_direction": "up" if s > 0.5 else "down",
            "pred_score": round(float(s), 4),
        })
    n = db.upsert("ml_predictions", rows, on_conflict="model_id,symbol,date")
    print(f"[predict] model {mid[:8]} ({model_row['name']}): {n} dự báo @ {asof}")
    return n


def _backfill_realized(asof: str) -> int:
    """Điền realized_outcome cho dự báo đã đủ horizon (dùng adj_close)."""
    pend = db.fetch_all(
        "ml_predictions",
        "select=id,symbol,date,horizon&realized_outcome=is.null&order=date",
    )
    if not pend:
        return 0
    syms = sorted({p["symbol"] for p in pend})
    ssql = ",".join(f"'{s}'" for s in syms)
    rows = mgmt.run_sql(
        f"select symbol, date::text as date, adj_close from price_history "
        f"where symbol in ({ssql}) and adj_close is not null order by symbol, date"
    ) or []
    series = defaultdict(list)
    for r in rows:
        series[r["symbol"]].append((r["date"], float(r["adj_close"])))
    idx = {s: {d: i for i, (d, _) in enumerate(recs)} for s, recs in series.items()}

    n = 0
    for p in pend:
        recs = series.get(p["symbol"])
        if not recs:
            continue
        i = idx[p["symbol"]].get(str(p["date"]))
        if i is None:
            continue
        j = i + int(p["horizon"])
        if j >= len(recs):
            continue                       # chưa đủ horizon → để sau
        ret = recs[j][1] / recs[i][1] - 1
        db.patch("ml_predictions", f"id=eq.{p['id']}", {
            "realized_outcome": "up" if ret > 0 else "down",
            "realized_return_pct": round(ret * 100, 4),
        })
        n += 1
    return n


def main() -> None:
    config.require_credentials()
    ap = argparse.ArgumentParser()
    ap.add_argument("--date", help="phiên as-of (mặc định EOD mới nhất)")
    args = ap.parse_args()
    asof = args.date or _latest_date()

    models = db.fetch_all("ml_models", "select=id,name,universe,horizon&status=eq.validated&order=created_at.desc")
    print(f"[predict] {len(models)} model validated | as-of {asof}")
    total = 0
    for m in models:
        total += _predict_model(m, asof)

    nb = _backfill_realized(asof)
    print(f"[predict] xong: {total} dự báo mới | backfill realized {nb}")


if __name__ == "__main__":
    main()
