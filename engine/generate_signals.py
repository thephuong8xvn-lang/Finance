"""Chạy chiến lược hệ thống trên dữ liệu -> ghi `signals` (upsert idempotent).

Đọc price_history + indicators, dò sự kiện theo config_json của từng chiến lược.

Dùng:
    python generate_signals.py --group VN30
    python generate_signals.py --symbols HPG,FPT
    python generate_signals.py --strategy RSI_OVERSOLD_BOUNCE --group VN30
"""
from __future__ import annotations

import argparse
import time
from datetime import date

import pandas as pd

import config
import db
import strategy_rules as sr
from data_sources import get_data_source


def _load_strategies(code: str | None) -> list[dict]:
    """Chiến lược hệ thống + chiến lược user đang chạy (P2.6)."""
    params = (
        "select=id,code,name,config_json,status,owner_type"
        "&or=(owner_type.eq.system,and(owner_type.eq.user,status.in.(backtesting,validated,live)))"
        "&order=code"
    )
    if code:
        params += f"&code=eq.{code}"
    return db.fetch_all("strategies", params)


def _symbol_exchange() -> dict[str, str]:
    return {r["symbol"]: r["exchange_code"] for r in db.fetch_all("symbols", "select=symbol,exchange_code")}


def _regime_by_date() -> dict[str, str]:
    """{date: trend} từ market_regimes (P3.2) — để gate tín hiệu MUA theo chế độ thị trường."""
    return {r["date"]: r["trend"] for r in db.fetch_all("market_regimes", "select=date,trend")}


def _gate_by_regime(events: list[dict], preferred: list | None, regime_map: dict[str, str]) -> list[dict]:
    """Nếu chiến lược khai báo preferred_regimes: chỉ giữ tín hiệu MUA khi trend ngày đó
    nằm trong danh sách. Tín hiệu BÁN (thoát) luôn được giữ."""
    if not preferred:
        return events
    out = []
    for e in events:
        if e["signal_type"] != "buy":
            out.append(e)
            continue
        if regime_map.get(str(e["trigger_date"])[:10]) in preferred:
            out.append(e)
    return out


def _resolve_symbols(args) -> list[str]:
    if args.symbols:
        return [s.strip().upper() for s in args.symbols.split(",") if s.strip()]
    if args.group:
        syms = get_data_source().group_symbols(args.group)
        if syms:
            return syms
    rows = db.fetch_all("price_history", "select=symbol&order=symbol")
    return sorted({r["symbol"] for r in rows})


def _build_frame(symbol: str) -> pd.DataFrame | None:
    px = db.fetch_all("price_history", f"select=date,close,volume&symbol=eq.{symbol}&order=date")
    if len(px) < 60:
        return None
    ind = db.fetch_all("indicators", f"select=date,indicator_code,value&symbol=eq.{symbol}")
    pf = pd.DataFrame(px).set_index("date")
    pf[["close", "volume"]] = pf[["close", "volume"]].astype(float)
    if ind:
        wide = pd.DataFrame(ind).pivot(index="date", columns="indicator_code", values="value")
        df = pf.join(wide, how="left")
    else:
        df = pf
    df = df.sort_index()
    df["avg_turnover_20"] = (df["close"] * df["volume"]).rolling(20).mean()
    return df


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--group", help="Nhóm chỉ số, vd VN30")
    ap.add_argument("--symbols", help="Danh sách mã")
    ap.add_argument("--strategy", help="Chỉ chạy 1 chiến lược theo code")
    args = ap.parse_args()

    config.require_credentials()
    strategies = _load_strategies(args.strategy)
    if not strategies:
        print("Không có chiến lược hệ thống nào.")
        return
    sym_exch = _symbol_exchange()
    regime_map = _regime_by_date()
    symbols = _resolve_symbols(args)
    gated = [s["code"] for s in strategies if s["config_json"].get("preferred_regimes")]
    print(f"[signals] {len(strategies)} chiến lược × {len(symbols)} mã"
          + (f" | gate regime: {gated}" if gated else ""))

    total = 0
    by_type: dict[str, int] = {}
    failed: list[str] = []
    for i, sym in enumerate(symbols, 1):
        try:
            df = _build_frame(sym)
            if df is None or df.empty:
                continue
            latest = date.fromisoformat(str(df.index[-1])[:10])
            exch = sym_exch.get(sym, "")
            rows: list[dict] = []
            for st in strategies:
                events = sr.detect_events(st["code"], st["config_json"], df, exch)
                events = _gate_by_regime(events, st["config_json"].get("preferred_regimes"), regime_map)
                for ev in events:
                    row = sr.build_signal(st["id"], sym, ev, st["config_json"], latest)
                    rows.append(row)
                    by_type[row["signal_type"]] = by_type.get(row["signal_type"], 0) + 1
            if rows:
                sent = db.upsert("signals", rows, on_conflict="strategy_id,symbol,trigger_date,signal_type")
                total += sent
            print(f"  [{i}/{len(symbols)}] {sym}: {len(rows)} tín hiệu")
        except Exception as e:  # noqa: BLE001
            failed.append(sym)
            print(f"  [{i}/{len(symbols)}] {sym}: LỖI {e}")
        time.sleep(0.05)

    print(f"[signals] xong: {total} tín hiệu ({by_type}); lỗi {len(failed)} mã: {failed[:20]}")
    print(f"[signals] tổng row signals trong DB: {db.count('signals')}")


if __name__ == "__main__":
    main()
