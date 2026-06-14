"""Step P3.1 — Tối ưu tham số chiến lược (walk-forward IS/OOS).

Quét lưới tham số từ config_json, tách in-sample (IS) / out-of-sample (OOS),
chọn tổ hợp theo metric OOS, gắn cờ overfit khi IS đẹp mà OOS sụp.
KHÔNG ghi đè chiến lược gốc — chỉ ghi `strategy_optimizations`.

Hàng đợi: UI insert row status='queued' → script này xử lý.

Dùng:
    python optimize_strategy.py --queue              # xử lý mọi row queued
    python optimize_strategy.py --opt-id <uuid>      # xử lý 1 row cụ thể
    python optimize_strategy.py --strategy MA_CROSS_50_200 --user <uuid>  # ad hoc
"""
from __future__ import annotations

import argparse
import itertools
from collections import defaultdict
from datetime import date, timedelta

import pandas as pd

import apply_migration as mgmt
import backtest
import config
import db
import strategy_rules as sr
from data_sources import get_data_source
from generate_signals import _symbol_exchange

# Chỉ báo MA/EMA có sẵn trong `indicators` + chu kỳ (để xếp thứ tự fast<slow)
_MA_PERIODS = {"EMA12": 12, "MA20": 20, "EMA26": 26, "MA50": 50, "MA200": 200}
# Lưới risk (giữ gọn để chạy nhanh; có thể nới sau)
_RISK_STOPS = [6, 8, 10]
_RISK_TARGETS = [15, 20, 25]
# Lưới ngưỡng RSI
_RSI_ENTRY = [25, 30, 35]
_RSI_EXIT = [65, 70, 75]


def _signal_variants(cfg: dict) -> list[dict]:
    """Sinh các biến thể tham số TÍN HIỆU (entry/exit) — risk xử lý riêng."""
    entry_rule = (cfg.get("entry") or {}).get("rule")
    variants: list[dict] = []

    if entry_rule == "cross_above":
        names = list(_MA_PERIODS)
        for fast, slow in itertools.product(names, names):
            if _MA_PERIODS[fast] >= _MA_PERIODS[slow]:
                continue
            variants.append({
                "entry": {"rule": "cross_above", "fast": fast, "slow": slow},
                "exit": {"rule": "cross_below", "fast": fast, "slow": slow},
            })
    elif entry_rule == "rsi_cross_up":
        for e, x in itertools.product(_RSI_ENTRY, _RSI_EXIT):
            variants.append({
                "entry": {"rule": "rsi_cross_up", "indicator": "RSI14", "threshold": e},
                "exit": {"rule": "rsi_cross_down", "indicator": "RSI14", "threshold": x},
            })
    else:
        # macd/bb/volume_breakout... giữ nguyên tín hiệu, chỉ tối ưu risk
        variants.append({"entry": cfg.get("entry", {}), "exit": cfg.get("exit", {})})
    return variants


def _risk_variants(cfg: dict) -> list[dict]:
    base_pos = (cfg.get("risk") or {}).get("max_position_pct", 10)
    return [
        {"stop_loss_pct": s, "target_pct": t, "max_position_pct": base_pos}
        for s, t in itertools.product(_RISK_STOPS, _RISK_TARGETS)
    ]


def _needed_codes(cfg: dict) -> list[str]:
    """Chỉ tải đúng indicator mà lưới cần (giảm payload)."""
    rule = (cfg.get("entry") or {}).get("rule")
    if rule == "cross_above":
        return list(_MA_PERIODS)
    if rule == "rsi_cross_up":
        return ["RSI14"]
    return list(_MA_PERIODS) + [
        "RSI14", "MACD", "MACD_SIGNAL", "BB_UPPER", "BB_MID", "BB_LOWER", "VOL_MA20",
    ]


def _chunks(lst, n):
    for i in range(0, len(lst), n):
        yield lst[i : i + n]


def _preload(symbols: list[str], pf: str, pt: str, codes: list[str]):
    """Tải MỘT LẦN qua Management API (không bị giới hạn 1000 dòng của PostgREST).

    Trả frames {sym: df(close/volume/indicators/avg_turnover_20)} cho detect_events
    và prices {sym: {date: OHLC}} cho simulate.
    """
    sym_exch = _symbol_exchange()
    frames, prices = {}, {}
    codes_sql = ",".join(f"'{c}'" for c in codes)
    for chunk in _chunks(symbols, 12):
        ssql = ",".join(f"'{s}'" for s in chunk)
        prows = mgmt.run_sql(
            f"select symbol, date::text as date, open, high, low, close, volume "
            f"from price_history where symbol in ({ssql}) "
            f"and date between '{pf}' and '{pt}' order by symbol, date"
        ) or []
        irows = mgmt.run_sql(
            f"select symbol, date::text as date, indicator_code, value "
            f"from indicators where symbol in ({ssql}) "
            f"and indicator_code in ({codes_sql}) and date between '{pf}' and '{pt}'"
        ) or []
        psym, isym = defaultdict(list), defaultdict(list)
        for r in prows:
            psym[r["symbol"]].append(r)
        for r in irows:
            isym[r["symbol"]].append(r)
        for sym in chunk:
            prs = psym.get(sym)
            if not prs or len(prs) < 60:
                continue
            pdf = pd.DataFrame(prs).set_index("date")
            for c in ("open", "high", "low", "close", "volume"):
                pdf[c] = pdf[c].astype(float)
            irs = isym.get(sym, [])
            if irs:
                wide = pd.DataFrame(irs).pivot(index="date", columns="indicator_code", values="value").astype(float)
                fr = pdf[["close", "volume"]].join(wide, how="left")
            else:
                fr = pdf[["close", "volume"]].copy()
            fr = fr.sort_index()
            fr["avg_turnover_20"] = (fr["close"] * fr["volume"]).rolling(20).mean()
            frames[sym] = fr
            prices[sym] = {
                r["date"]: {k: (float(r[k]) if r[k] is not None else None) for k in ("open", "high", "low", "close")}
                for r in prs
            }
    return frames, prices, sym_exch


def _events_for(code: str, variant: dict, base_cfg: dict, frames: dict, sym_exch: dict) -> dict:
    """events {sym:{buy:set,sell:set}} full kỳ cho 1 biến thể tín hiệu."""
    cfg = {**base_cfg, "entry": variant["entry"], "exit": variant["exit"]}
    out = {}
    for sym, df in frames.items():
        evs = sr.detect_events(code, cfg, df, sym_exch.get(sym, ""))
        out[sym] = {
            "buy": {str(e["trigger_date"]) for e in evs if e["signal_type"] == "buy"},
            "sell": {str(e["trigger_date"]) for e in evs if e["signal_type"] == "sell"},
        }
    return out


def _window(prices: dict, events: dict, d_from: str, d_to: str):
    """Cắt prices/events theo cửa sổ [d_from,d_to]; trả prices_w, events_w, dates."""
    pw, ew, dates = {}, {}, set()
    for sym, pmap in prices.items():
        sub = {d: v for d, v in pmap.items() if d_from <= d <= d_to}
        if not sub:
            continue
        pw[sym] = sub
        dates.update(sub)
        ev = events.get(sym, {"buy": set(), "sell": set()})
        ew[sym] = {
            "buy": {d for d in ev["buy"] if d_from <= d <= d_to},
            "sell": {d for d in ev["sell"] if d_from <= d <= d_to},
        }
    return pw, ew, sorted(dates)


def _metric(prices, events, d_from, d_to, risk, capital):
    pw, ew, dates = _window(prices, events, d_from, d_to)
    if len(dates) < 2:
        return None
    return backtest.simulate(pw, ew, dates, capital, risk)


def optimize(strategy: dict, years: int = 5, capital: float = 100_000_000,
             group: str = "VN30") -> dict:
    code, base_cfg = strategy["code"], strategy["config_json"]
    symbols = get_data_source().group_symbols(group)
    period_to = date.today()
    period_from = period_to - timedelta(days=int(years * 365.25))
    split = period_from + timedelta(days=int((period_to - period_from).days * 0.7))
    pf, ps, pt = period_from.isoformat(), split.isoformat(), period_to.isoformat()
    print(f"[opt] {code} | {group} {len(symbols)} mã | IS {pf}->{ps} | OOS {ps}->{pt}")

    frames, prices, sym_exch = _preload(symbols, pf, pt, _needed_codes(base_cfg))
    if not frames:
        raise RuntimeError("Không có dữ liệu giá/chỉ báo cho universe.")

    sig_vars = _signal_variants(base_cfg)
    risk_vars = _risk_variants(base_cfg)
    results = []
    for sv in sig_vars:
        events = _events_for(code, sv, base_cfg, frames, sym_exch)
        for rv in risk_vars:
            is_kpi = _metric(prices, events, pf, ps, rv, capital)
            oos_kpi = _metric(prices, events, ps, pt, rv, capital)
            if not is_kpi or not oos_kpi:
                continue
            is_ret, oos_ret = is_kpi["total_return_pct"], oos_kpi["total_return_pct"]
            overfit = (
                (is_ret > 5 and oos_ret < 0)
                or oos_kpi["total_trades"] < 10
                or is_kpi["sharpe_ratio"] >= 3.0
            )
            results.append({
                "params": {**sv, "risk": rv},
                "is_return_pct": is_ret,
                "oos_return_pct": oos_ret,
                "is_sharpe": is_kpi["sharpe_ratio"],
                "oos_sharpe": oos_kpi["sharpe_ratio"],
                "oos_trades": oos_kpi["total_trades"],
                "oos_max_dd_pct": oos_kpi["max_drawdown_pct"],
                "oos_win_rate_pct": oos_kpi["win_rate_pct"],
                "overfit": overfit,
            })

    if not results:
        raise RuntimeError("Không tổ hợp nào chạy được.")

    # Chọn theo OOS: ưu tiên tổ hợp đủ lệnh (>=10), không overfit, return OOS cao nhất.
    def rank_key(r):
        return (not r["overfit"], r["oos_trades"] >= 10, r["oos_return_pct"], r["oos_sharpe"])
    ranked = sorted(results, key=rank_key, reverse=True)
    best = ranked[0]

    return {
        "results": ranked[:40],
        "best_params": best["params"],
        "in_sample_metric": best["is_return_pct"],
        "out_sample_metric": best["oos_return_pct"],
        "overfit_flag": bool(best["overfit"]),
        "n_combinations": len(results),
        "walk_forward_windows": 2,
        "param_grid": {
            "signal_variants": len(sig_vars),
            "risk_stops": _RISK_STOPS, "risk_targets": _RISK_TARGETS,
        },
    }


def _process_row(row: dict) -> None:
    db.patch("strategy_optimizations", f"id=eq.{row['id']}", {"status": "running"})
    strat = db.fetch("strategies", f"select=id,code,name,config_json&id=eq.{row['strategy_id']}")
    if not strat:
        db.patch("strategy_optimizations", f"id=eq.{row['id']}",
                 {"status": "failed", "error": "strategy không tồn tại"})
        return
    try:
        out = optimize(strat[0])
        db.patch("strategy_optimizations", f"id=eq.{row['id']}", {
            "status": "done",
            "results_json": out["results"],
            "best_params_json": out["best_params"],
            "in_sample_metric": out["in_sample_metric"],
            "out_sample_metric": out["out_sample_metric"],
            "overfit_flag": out["overfit_flag"],
            "n_combinations": out["n_combinations"],
            "walk_forward_windows": out["walk_forward_windows"],
            "param_grid_json": out["param_grid"],
            "error": None,
        })
        print(f"[opt] xong {strat[0]['code']}: {out['n_combinations']} tổ hợp | "
              f"best OOS {out['out_sample_metric']}% | overfit={out['overfit_flag']}")
    except Exception as e:  # noqa: BLE001
        db.patch("strategy_optimizations", f"id=eq.{row['id']}",
                 {"status": "failed", "error": repr(e)[:300]})
        print(f"[opt] LỖI {strat[0]['code']}: {repr(e)[:200]}")


def main() -> None:
    config.require_credentials()
    ap = argparse.ArgumentParser()
    ap.add_argument("--queue", action="store_true", help="xử lý mọi row status=queued")
    ap.add_argument("--opt-id", help="xử lý 1 strategy_optimizations.id cụ thể")
    ap.add_argument("--strategy", help="ad hoc: code chiến lược (cần --user)")
    ap.add_argument("--user", help="user_id cho ad hoc")
    args = ap.parse_args()

    if args.opt_id:
        rows = db.fetch("strategy_optimizations", f"select=id,strategy_id&id=eq.{args.opt_id}")
        for r in rows:
            _process_row(r)
    elif args.strategy:
        if not args.user:
            raise SystemExit("--strategy cần kèm --user <uuid>")
        strat = db.fetch("strategies", f"select=id&code=eq.{args.strategy}")
        if not strat:
            raise SystemExit(f"Không thấy chiến lược {args.strategy}")
        ins = db.upsert("strategy_optimizations",
                        [{"strategy_id": strat[0]["id"], "user_id": args.user, "status": "queued"}],
                        on_conflict="id")
        # lấy lại row vừa tạo
        rows = db.fetch_all("strategy_optimizations",
                            f"select=id,strategy_id&strategy_id=eq.{strat[0]['id']}&user_id=eq.{args.user}&order=created_at.desc&limit=1")
        for r in rows:
            _process_row(r)
    else:
        queue = db.fetch_all("strategy_optimizations",
                             "select=id,strategy_id&status=eq.queued&order=created_at")
        if not queue:
            print("[opt] không có optimization chờ xử lý.")
            return
        print(f"[opt] {len(queue)} optimization chờ xử lý")
        for r in queue:
            _process_row(r)


if __name__ == "__main__":
    main()
