"""Chạy backtest 1 chiến lược -> ghi `backtest_results` + cập nhật latest_backtest_id.

Dùng:
    python run_backtest.py --strategy MA_CROSS_50_200 --group VN30 --years 5
    python run_backtest.py --strategy RSI_OVERSOLD_BOUNCE --group VN30 --walk-forward 4
"""
from __future__ import annotations

import argparse
import json
from datetime import date, timedelta

import pandas as pd

import backtest
import config
import db
import strategy_rules as sr
from data_sources import get_data_source
from generate_signals import _build_frame, _symbol_exchange


def _load_strategy(code: str) -> dict:
    rows = db.fetch_all("strategies", f"select=id,code,name,config_json&code=eq.{code}")
    if not rows:
        raise SystemExit(f"Không tìm thấy chiến lược {code}")
    return rows[0]


def _benchmark(period_from: str, period_to: str, initial_capital: float):
    rows = db.fetch_all(
        "index_history",
        f"select=date,close&index_code=eq.VNINDEX&date=gte.{period_from}&date=lte.{period_to}&order=date",
    )
    if not rows:
        return None, None
    start, end = float(rows[0]["close"]), float(rows[-1]["close"])
    ret_pct = (end / start - 1) * 100
    curve = [{"date": r["date"], "equity": round(initial_capital * float(r["close"]) / start, 2)} for r in rows]
    return round(ret_pct, 4), curve


def _prepare(symbols, strategy, period_from: date, period_to: date):
    """Trả về prices {sym:{date:{ohlc}}}, events {sym:{buy:set,sell:set}}, dates[]."""
    sym_exch = _symbol_exchange()
    prices: dict[str, dict] = {}
    events: dict[str, dict] = {}
    all_dates: set[str] = set()
    cfg = strategy["config_json"]
    pf, pt = period_from.isoformat(), period_to.isoformat()

    for sym in symbols:
        df = _build_frame(sym)
        if df is None or df.empty:
            continue
        evs = sr.detect_events(strategy["code"], cfg, df, sym_exch.get(sym, ""))
        buy = {e["trigger_date"] for e in evs if e["signal_type"] == "buy" and pf <= str(e["trigger_date"]) <= pt}
        sell = {e["trigger_date"] for e in evs if e["signal_type"] == "sell" and pf <= str(e["trigger_date"]) <= pt}
        px = db.fetch_all(
            "price_history",
            f"select=date,open,high,low,close&symbol=eq.{sym}&date=gte.{pf}&date=lte.{pt}&order=date",
        )
        pmap = {}
        for r in px:
            pmap[r["date"]] = {k: (float(r[k]) if r[k] is not None else None) for k in ("open", "high", "low", "close")}
            all_dates.add(r["date"])
        prices[sym] = pmap
        events[sym] = {"buy": buy, "sell": sell}

    return prices, events, sorted(all_dates)


def _run_window(symbols, strategy, pf: date, pt: date, capital: float):
    prices, events, dates = _prepare(symbols, strategy, pf, pt)
    if not dates:
        return None
    risk = strategy["config_json"].get("risk", {})
    return backtest.simulate(prices, events, dates, capital, risk)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--strategy", required=True)
    ap.add_argument("--group", default="VN30")
    ap.add_argument("--symbols")
    ap.add_argument("--years", type=int, default=5)
    ap.add_argument("--capital", type=float, default=100_000_000)
    ap.add_argument("--walk-forward", type=int, default=0, help="số fold (>=2) để chạy walk-forward")
    args = ap.parse_args()

    config.require_credentials()
    strat = _load_strategy(args.strategy)
    if args.symbols:
        symbols = [s.strip().upper() for s in args.symbols.split(",") if s.strip()]
    else:
        symbols = get_data_source().group_symbols(args.group)
    universe = args.symbols or args.group

    period_to = date.today()
    period_from = period_to - timedelta(days=int(args.years * 365.25))
    print(f"[backtest] {strat['code']} | {universe} ({len(symbols)} mã) | {period_from} -> {period_to}")

    if args.walk_forward and args.walk_forward >= 2:
        # Walk-forward: chia kỳ thành k fold OOS liên tiếp, vốn cuốn chiếu.
        k = args.walk_forward
        total_days = (period_to - period_from).days
        bounds = [period_from + timedelta(days=int(total_days * j / k)) for j in range(k + 1)]
        cap = args.capital
        all_trades, eq_all = [], []
        for j in range(k):
            res = _run_window(symbols, strat, bounds[j], bounds[j + 1], cap)
            if not res:
                continue
            all_trades += res["trades"]
            eq_all += res["equity_curve"]
            cap = res["equity_curve"][-1]["equity"]  # cuốn chiếu vốn sang fold sau
            print(f"  fold {j+1}/{k} {bounds[j]}→{bounds[j+1]}: "
                  f"ret kỳ {res['total_return_pct']}% | {res['total_trades']} lệnh")
        kpi = backtest._kpis(eq_all, all_trades, args.capital,
                             [eq_all[0]["date"], eq_all[-1]["date"]], backtest.DEFAULT_FEES)
        validation_method = "walk_forward"
    else:
        kpi = _run_window(symbols, strat, period_from, period_to, args.capital)
        validation_method = "in_sample_only"

    if not kpi:
        raise SystemExit("Không có dữ liệu trong kỳ backtest.")

    bench_ret, bench_curve = _benchmark(period_from.isoformat(), period_to.isoformat(), args.capital)
    alpha = round(kpi["total_return_pct"] - bench_ret, 4) if bench_ret is not None else None
    is_overfit = backtest.overfit_warning(kpi)

    row = {
        "strategy_id": strat["id"],
        "period_from": period_from.isoformat(), "period_to": period_to.isoformat(),
        "universe": universe, "initial_capital": args.capital,
        "total_return_pct": kpi["total_return_pct"], "cagr_pct": kpi["cagr_pct"],
        "sharpe_ratio": kpi["sharpe_ratio"], "max_drawdown_pct": kpi["max_drawdown_pct"],
        "win_rate_pct": kpi["win_rate_pct"], "profit_factor": kpi["profit_factor"],
        "total_trades": kpi["total_trades"], "avg_holding_days": kpi["avg_holding_days"],
        "benchmark_return_pct": bench_ret, "alpha_vs_benchmark": alpha,
        "validation_method": validation_method, "is_overfit_warning": is_overfit,
        "equity_curve_json": {"strategy": kpi["equity_curve"], "benchmark": bench_curve},
        "trades_json": kpi["trades"],
        "fees_config_json": kpi["fees_config"],
    }
    # ghi và lấy id
    url = f"{config.SUPABASE_URL}/rest/v1/backtest_results"
    import requests
    resp = requests.post(url, headers={**db._headers(), "Prefer": "return=representation"},
                         data=json.dumps(row), timeout=60)
    resp.raise_for_status()
    bt_id = resp.json()[0]["id"]
    # cập nhật strategy.latest_backtest_id
    requests.patch(f"{config.SUPABASE_URL}/rest/v1/strategies?id=eq.{strat['id']}",
                   headers={**db._headers(), "Prefer": "return=minimal"},
                   data=json.dumps({"latest_backtest_id": bt_id}), timeout=60).raise_for_status()

    print(f"\n=== KPI {strat['code']} ({validation_method}) ===")
    print(f"  Return        : {kpi['total_return_pct']}%   | CAGR {kpi['cagr_pct']}%")
    print(f"  Benchmark VNI : {bench_ret}%   | Alpha {alpha}%")
    print(f"  Sharpe        : {kpi['sharpe_ratio']}   | MaxDD {kpi['max_drawdown_pct']}%")
    print(f"  Win rate      : {kpi['win_rate_pct']}%   | PF {kpi['profit_factor']}")
    print(f"  Trades        : {kpi['total_trades']}   | Avg hold {kpi['avg_holding_days']} phiên")
    print(f"  Overfit warn  : {is_overfit}")
    print(f"  backtest_id   : {bt_id}")


if __name__ == "__main__":
    main()
