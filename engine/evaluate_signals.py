"""Step P2.7 — Đánh giá hiệu suất tín hiệu -> `signal_performance`.

Với mỗi signal đủ tuổi: tính return lý thuyết tại horizon 5/10/20 phiên
(theo adj_close), hit_target/hit_stop (chạm mốc nào trước trong cửa sổ),
và real_user_outcome_pct (TB net_pnl_pct các lệnh thật signal_based).

Buy : return = (p_N / p_0 - 1) × 100
Sell: return = (p_0 / p_N - 1) × 100  (mức lỗ tránh được nếu thoát theo tín hiệu)

Dùng:
    python evaluate_signals.py
"""
from __future__ import annotations

import config
import db

_HORIZONS = (5, 10, 20)


def _f(v):
    try:
        return float(v) if v is not None else None
    except (TypeError, ValueError):
        return None


def _price_series(symbol: str) -> tuple[list[str], dict[str, float]]:
    rows = db.fetch_all(
        "price_history", f"select=date,adj_close&symbol=eq.{symbol}&order=date"
    )
    dates = [r["date"] for r in rows]
    return dates, {r["date"]: _f(r["adj_close"]) for r in rows}


def main() -> None:
    config.require_credentials()
    signals = db.fetch_all(
        "signals",
        "select=id,strategy_id,symbol,signal_type,trigger_date,"
        "price_at_signal,suggested_stop_loss,suggested_target&order=symbol",
    )
    print(f"[sigperf] {len(signals)} tín hiệu")

    # kết quả thực tế trung bình theo signal (từ trade_journal + trade_reports)
    real: dict[str, list[float]] = {}
    trades = db.fetch_all(
        "trade_journal",
        "select=id,source_signal_id&entry_type=eq.signal_based&status=eq.closed",
    )
    if trades:
        ids = [t["id"] for t in trades]
        reports = {}
        for i in range(0, len(ids), 100):
            chunk = ",".join(ids[i : i + 100])
            for r in db.fetch_all("trade_reports", f"select=trade_id,net_pnl_pct&trade_id=in.({chunk})"):
                reports[r["trade_id"]] = _f(r["net_pnl_pct"])
        for t in trades:
            sid = t.get("source_signal_id")
            pct = reports.get(t["id"])
            if sid and pct is not None:
                real.setdefault(sid, []).append(pct)

    cache: dict[str, tuple[list[str], dict[str, float]]] = {}
    rows_out: list[dict] = []
    for sig in signals:
        sym = sig["symbol"]
        if sym not in cache:
            cache[sym] = _price_series(sym)
        dates, px = cache[sym]
        t0 = sig["trigger_date"]
        if t0 not in px or px[t0] in (None, 0):
            continue
        i0 = dates.index(t0)
        p0 = px[t0]
        is_buy = sig["signal_type"] in ("buy",)
        target = _f(sig.get("suggested_target"))
        stop = _f(sig.get("suggested_stop_loss"))

        for hz in _HORIZONS:
            if i0 + hz >= len(dates):
                continue  # chưa đủ tuổi
            p_n = px[dates[i0 + hz]]
            if p_n is None:
                continue
            ret = (p_n / p0 - 1) * 100 if is_buy else (p0 / p_n - 1) * 100

            hit_t = hit_s = None
            if is_buy and (target or stop):
                hit_t, hit_s = False, False
                for d in dates[i0 + 1 : i0 + hz + 1]:
                    p = px.get(d)
                    if p is None:
                        continue
                    if target and p >= target:
                        hit_t = True
                        break
                    if stop and p <= stop:
                        hit_s = True
                        break

            user_pcts = real.get(sig["id"])
            rows_out.append(
                {
                    "signal_id": sig["id"],
                    "strategy_id": sig["strategy_id"],
                    "symbol": sym,
                    "evaluation_horizon_days": hz,
                    "return_at_horizon_pct": round(ret, 4),
                    "hit_target": hit_t,
                    "hit_stop": hit_s,
                    "real_user_outcome_pct": (
                        round(sum(user_pcts) / len(user_pcts), 4) if user_pcts else None
                    ),
                }
            )

    n = db.upsert("signal_performance", rows_out, on_conflict="signal_id,evaluation_horizon_days")
    print(f"[sigperf] upsert {n} row; tổng DB: {db.count('signal_performance')}")

    # refresh bảng xếp hạng
    ranked = db.rpc("refresh_strategy_scorecard")
    print(f"[sigperf] refresh_strategy_scorecard: {ranked} chiến lược")


if __name__ == "__main__":
    main()
