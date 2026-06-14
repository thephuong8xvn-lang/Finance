"""Step P3.3 — Phân tích rủi ro danh mục: VaR + tương quan + tập trung ngành.

Tính trên vị thế MỞ:
- thật: trade_journal status='open' (1 danh mục/user, portfolio_id=null)
- ảo:  paper_positions quantity>0 (mỗi paper_portfolio)

Dùng adj_close (window phiên gần nhất) → lợi suất ngày → ma trận hiệp phương sai.
VaR historical 95/99% + parametric, biến động annualized, đóng góp rủi ro từng vị thế,
tập trung ngành, và cảnh báo theo ngưỡng `profiles`. Ghi `portfolio_risk_snapshots`.

Dùng:
    python compute_portfolio_risk.py            # window 120, ngày EOD mới nhất
    python compute_portfolio_risk.py --window 90
"""
from __future__ import annotations

import argparse
from collections import defaultdict

import numpy as np
import pandas as pd

import apply_migration as mgmt
import config
import db

Z95, Z99 = 1.645, 2.326


def _latest_date() -> str:
    r = mgmt.run_sql("select max(date)::text as d from price_history")
    return r[0]["d"]


def _sector_map() -> dict[str, str]:
    rows = mgmt.run_sql(
        "select s.symbol, coalesce(sec.name_vi,'Khác') as sector "
        "from symbols s left join sectors sec on sec.id = s.sector_id"
    ) or []
    return {r["symbol"]: r["sector"] for r in rows}


def _returns(symbols: list[str], window: int, asof: str) -> pd.DataFrame:
    """DataFrame lợi suất ngày (cột=symbol), căn theo ngày chung, window+buffer phiên."""
    if not symbols:
        return pd.DataFrame()
    ssql = ",".join(f"'{s}'" for s in symbols)
    rows = mgmt.run_sql(
        f"select symbol, date::text as date, adj_close from price_history "
        f"where symbol in ({ssql}) and date <= '{asof}' and adj_close is not null "
        f"order by symbol, date"
    ) or []
    by = defaultdict(list)
    for r in rows:
        by[r["symbol"]].append((r["date"], float(r["adj_close"])))
    series = {}
    for sym, rec in by.items():
        s = pd.Series({d: v for d, v in rec}).sort_index().tail(window + 1)
        series[sym] = s
    if not series:
        return pd.DataFrame()
    px = pd.DataFrame(series).sort_index()
    rets = px.pct_change().dropna(how="all")
    return rets.dropna()  # chỉ giữ ngày đủ mọi mã


def _latest_price(symbols: list[str], asof: str) -> dict[str, float]:
    ssql = ",".join(f"'{s}'" for s in symbols)
    rows = mgmt.run_sql(
        f"select distinct on (symbol) symbol, adj_close from price_history "
        f"where symbol in ({ssql}) and date <= '{asof}' and adj_close is not null "
        f"order by symbol, date desc"
    ) or []
    return {r["symbol"]: float(r["adj_close"]) for r in rows}


def _compute(positions: list[dict], window: int, asof: str,
             sectors: dict, thresholds: dict) -> dict | None:
    """positions: [{symbol, value}]. Trả dict các chỉ số rủi ro hoặc None nếu thiếu dữ liệu."""
    syms = [p["symbol"] for p in positions]
    total = sum(p["value"] for p in positions)
    if total <= 0 or len(syms) < 2:
        return None
    rets = _returns(syms, window, asof)
    # chỉ giữ mã có đủ chuỗi lợi suất
    syms = [s for s in syms if s in rets.columns]
    if len(syms) < 2 or len(rets) < 20:
        return None
    rets = rets[syms]
    w = np.array([next(p["value"] for p in positions if p["symbol"] == s) for s in syms]) / total

    port_ret = rets.values @ w
    cov = np.cov(rets.values.T)                     # hiệp phương sai ngày
    port_var = float(w @ cov @ w)
    port_vol_daily = float(np.sqrt(max(port_var, 0)))

    var95 = max(-np.percentile(port_ret, 5) * 100, 0.0)
    var99 = max(-np.percentile(port_ret, 1) * 100, 0.0)
    mean, std = float(port_ret.mean()), float(port_ret.std(ddof=1))
    var95_param = max(-(mean - Z95 * std) * 100, 0.0)
    ann_vol = port_vol_daily * np.sqrt(252) * 100

    corr = rets.corr()
    # cặp tương quan cao nhất (off-diagonal)
    max_pair, max_corr = None, -1.0
    for i in range(len(syms)):
        for j in range(i + 1, len(syms)):
            c = float(corr.iloc[i, j])
            if c > max_corr:
                max_corr, max_pair = c, {"a": syms[i], "b": syms[j], "corr": round(c, 3)}

    # đóng góp rủi ro (component): w_i * (Σw)_i / port_var, tổng = 1
    mc = cov @ w
    contrib = (w * mc / port_var) if port_var > 0 else np.zeros(len(syms))
    vol_i = np.sqrt(np.clip(np.diag(cov), 0, None)) * np.sqrt(252) * 100

    pos_json = []
    for i, s in enumerate(syms):
        val = next(p["value"] for p in positions if p["symbol"] == s)
        pos_json.append({
            "symbol": s, "value": round(val), "weight_pct": round(w[i] * 100, 2),
            "vol_pct": round(float(vol_i[i]), 2),
            "risk_contribution_pct": round(float(contrib[i]) * 100, 2),
            "sector": sectors.get(s, "Khác"),
        })

    # tập trung ngành
    by_sector = defaultdict(float)
    for i, s in enumerate(syms):
        by_sector[sectors.get(s, "Khác")] += w[i] * 100
    top_conc = sorted(({"sector": k, "pct": round(v, 2)} for k, v in by_sector.items()),
                      key=lambda x: x["pct"], reverse=True)

    # cảnh báo theo ngưỡng
    sug = []
    max_pos = float(thresholds.get("max_position_pct", 10) or 10)
    max_sec = float(thresholds.get("max_sector_concentration_pct", 40) or 40)
    if max_corr >= 0.8 and max_pair:
        sug.append({"level": "warn",
                    "text": f"{max_pair['a']} và {max_pair['b']} tương quan rất cao ({max_pair['corr']}) — rủi ro trùng lặp, ít đa dạng hoá."})
    over_pos = [p for p in pos_json if p["weight_pct"] > max_pos]
    for p in over_pos:
        sug.append({"level": "warn",
                    "text": f"{p['symbol']} chiếm {p['weight_pct']}% danh mục, vượt trần {max_pos:.0f}%/vị thế."})
    for c in top_conc:
        if c["pct"] > max_sec:
            sug.append({"level": "warn",
                        "text": f"Ngành {c['sector']} chiếm {c['pct']:.0f}% danh mục, vượt trần tập trung {max_sec:.0f}%."})
    if ann_vol >= 40:
        sug.append({"level": "info", "text": f"Biến động danh mục cao (~{ann_vol:.0f}%/năm)."})
    if not sug:
        sug.append({"level": "ok", "text": "Chưa phát hiện rủi ro tập trung/tương quan vượt ngưỡng."})

    return {
        "n_positions": len(syms), "portfolio_value": round(total), "window_days": int(len(rets)),
        "var_95_pct": round(var95, 3), "var_99_pct": round(var99, 3),
        "var_95_amount": round(var95 / 100 * total), "var_99_amount": round(var99 / 100 * total),
        "var_95_param_pct": round(var95_param, 3),
        "annualized_vol_pct": round(float(ann_vol), 2),
        "max_pair_corr": round(max_corr, 3), "max_pair_json": max_pair,
        "positions_json": pos_json,
        "correlation_json": {"symbols": syms, "matrix": [[round(float(corr.iloc[i, j]), 3) for j in range(len(syms))] for i in range(len(syms))]},
        "top_concentration_json": top_conc, "suggestions_json": sug,
    }


def _write(user_id: str, scope: str, portfolio_id: str | None, asof: str, m: dict) -> None:
    flt = f"user_id=eq.{user_id}&scope=eq.{scope}&date=eq.{asof}"
    flt += f"&portfolio_id=eq.{portfolio_id}" if portfolio_id else "&portfolio_id=is.null"
    import requests
    requests.delete(f"{config.SUPABASE_URL}/rest/v1/portfolio_risk_snapshots?{flt}",
                    headers=db._headers(), timeout=30)
    row = {"user_id": user_id, "scope": scope, "portfolio_id": portfolio_id, "date": asof, **m}
    db.upsert("portfolio_risk_snapshots", [row], on_conflict="id")


def main() -> None:
    config.require_credentials()
    ap = argparse.ArgumentParser()
    ap.add_argument("--window", type=int, default=120, help="số phiên tính tương quan/VaR")
    ap.add_argument("--date", help="ngày as-of (mặc định EOD mới nhất)")
    args = ap.parse_args()

    asof = args.date or _latest_date()
    sectors = _sector_map()
    profiles = {r["id"]: r for r in db.fetch_all(
        "profiles", "select=id,max_position_pct,max_sector_concentration_pct")}
    print(f"[risk] as-of {asof} | window {args.window}")

    # giá mới nhất dùng định giá — gom mọi symbol cần
    n_written = 0

    # ---- danh mục THẬT ----
    real = db.fetch_all("trade_journal", "select=user_id,symbol,quantity&status=eq.open")
    by_user = defaultdict(list)
    for r in real:
        by_user[r["user_id"]].append(r)
    for uid, rows in by_user.items():
        syms = list({r["symbol"] for r in rows})
        lp = _latest_price(syms, asof)
        agg = defaultdict(float)
        for r in rows:
            agg[r["symbol"]] += float(r["quantity"]) * lp.get(r["symbol"], 0)
        positions = [{"symbol": s, "value": v} for s, v in agg.items() if v > 0]
        m = _compute(positions, args.window, asof, sectors, profiles.get(uid, {}))
        if m:
            _write(uid, "real", None, asof, m)
            n_written += 1
            print(f"[risk] real user {uid[:8]}: {m['n_positions']} mã | VaR95 {m['var_95_pct']}% | maxcorr {m['max_pair_corr']}")

    # ---- danh mục ẢO ----
    pf_owner = {p["id"]: p["user_id"] for p in db.fetch_all("paper_portfolios", "select=id,user_id")}
    pos = db.fetch_all("paper_positions", "select=portfolio_id,symbol,quantity&quantity=gt.0")
    by_pf = defaultdict(list)
    for r in pos:
        by_pf[r["portfolio_id"]].append(r)
    for pid, rows in by_pf.items():
        uid = pf_owner.get(pid)
        if not uid:
            continue
        syms = list({r["symbol"] for r in rows})
        lp = _latest_price(syms, asof)
        agg = defaultdict(float)
        for r in rows:
            agg[r["symbol"]] += float(r["quantity"]) * lp.get(r["symbol"], 0)
        positions = [{"symbol": s, "value": v} for s, v in agg.items() if v > 0]
        m = _compute(positions, args.window, asof, sectors, profiles.get(uid, {}))
        if m:
            _write(uid, "paper", pid, asof, m)
            n_written += 1
            print(f"[risk] paper {pid[:8]}: {m['n_positions']} mã | VaR95 {m['var_95_pct']}% | maxcorr {m['max_pair_corr']}")

    print(f"[risk] xong: {n_written} snapshot rủi ro.")


if __name__ == "__main__":
    main()
