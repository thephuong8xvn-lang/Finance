"""Step P3.4 — Dựng feature + label cho ML dự báo xu hướng. CHỐNG LEAKAGE.

Nguyên tắc:
- Mọi feature tại phiên t chỉ dùng dữ liệu ≤ t (chỉ báo point-in-time, momentum quá khứ,
  regime as-of t). KHÔNG dùng giá trị tương lai.
- Label = hướng lợi suất forward sau `horizon` phiên (adj_close[t+H]/adj_close[t] - 1 > 0).
  Nhãn dùng dữ liệu tương lai → khi train/test phải EMBARGO `horizon` phiên ở ranh giới.
- Hàng `horizon` phiên cuối mỗi mã: chưa có nhãn (dùng được để DỰ BÁO, không để train).

build_dataset(...) trả DataFrame: symbol, date, <features>, label, fwd_return.
"""
from __future__ import annotations

from collections import defaultdict

import numpy as np
import pandas as pd

import apply_migration as mgmt

FEATURE_SET_VERSION = "tech_regime_v1"

# Thứ tự feature CỐ ĐỊNH (model phụ thuộc đúng thứ tự này)
FEATURE_COLS = [
    "rsi14", "macd_hist_norm", "px_vs_ma20", "px_vs_ma50", "px_vs_ma200",
    "ma20_vs_ma50", "bb_pos", "atr_pct", "vol_ratio",
    "mom_5", "mom_10", "mom_20",
    "reg_trend_up", "reg_trend_down", "reg_breadth", "reg_vs_ma200", "reg_vol_high",
]
_IND_CODES = ["MA20", "MA50", "MA200", "RSI14", "MACD", "MACD_SIGNAL",
              "BB_UPPER", "BB_LOWER", "ATR14", "VOL_MA20"]


def _chunks(lst, n):
    for i in range(0, len(lst), n):
        yield lst[i : i + n]


def _regime_frame() -> pd.DataFrame:
    rows = mgmt.run_sql(
        "select date::text as date, trend, breadth_pct, vnindex_vs_ma200_pct, volatility "
        "from market_regimes order by date"
    ) or []
    if not rows:
        return pd.DataFrame()
    df = pd.DataFrame(rows).set_index("date")
    return df


def _symbol_features(pdf: pd.DataFrame, idf: pd.DataFrame, horizon: int) -> pd.DataFrame:
    """pdf: date-index close/adj_close/volume. idf: date-index indicator cols."""
    df = pdf.join(idf, how="left").sort_index()
    close = df["close"]
    out = pd.DataFrame(index=df.index)
    out["rsi14"] = df.get("RSI14")
    macd = df.get("MACD"); macds = df.get("MACD_SIGNAL")
    out["macd_hist_norm"] = (macd - macds) / close if macd is not None and macds is not None else np.nan
    out["px_vs_ma20"] = close / df.get("MA20") - 1
    out["px_vs_ma50"] = close / df.get("MA50") - 1
    out["px_vs_ma200"] = close / df.get("MA200") - 1
    out["ma20_vs_ma50"] = df.get("MA20") / df.get("MA50") - 1
    bb_u, bb_l = df.get("BB_UPPER"), df.get("BB_LOWER")
    out["bb_pos"] = (close - bb_l) / (bb_u - bb_l)
    out["atr_pct"] = df.get("ATR14") / close
    out["vol_ratio"] = df["volume"] / df.get("VOL_MA20")
    out["mom_5"] = close / close.shift(5) - 1
    out["mom_10"] = close / close.shift(10) - 1
    out["mom_20"] = close / close.shift(20) - 1
    # label forward (dùng adj_close để tính lợi suất)
    adj = df["adj_close"]
    fwd = adj.shift(-horizon) / adj - 1
    out["fwd_return"] = fwd
    out["label"] = (fwd > 0).astype("float")
    out.loc[fwd.isna(), "label"] = np.nan       # hàng cuối chưa đủ horizon → không có nhãn
    return out


def build_dataset(symbols: list[str], horizon: int, asof: str | None = None) -> pd.DataFrame:
    reg = _regime_frame()
    frames = []
    for chunk in _chunks(symbols, 10):
        ssql = ",".join(f"'{s}'" for s in chunk)
        asof_f = f"and date <= '{asof}'" if asof else ""
        prows = mgmt.run_sql(
            f"select symbol, date::text as date, close, adj_close, volume from price_history "
            f"where symbol in ({ssql}) {asof_f} order by symbol, date"
        ) or []
        codes_sql = ",".join(f"'{c}'" for c in _IND_CODES)
        irows = mgmt.run_sql(
            f"select symbol, date::text as date, indicator_code, value from indicators "
            f"where symbol in ({ssql}) and indicator_code in ({codes_sql}) {asof_f}"
        ) or []
        psym, isym = defaultdict(list), defaultdict(list)
        for r in prows:
            psym[r["symbol"]].append(r)
        for r in irows:
            isym[r["symbol"]].append(r)
        for sym in chunk:
            prs = psym.get(sym)
            if not prs or len(prs) < 250:
                continue
            pdf = pd.DataFrame(prs).set_index("date")
            for c in ("close", "adj_close", "volume"):
                pdf[c] = pdf[c].astype(float)
            irs = isym.get(sym, [])
            idf = (pd.DataFrame(irs).pivot(index="date", columns="indicator_code", values="value").astype(float)
                   if irs else pd.DataFrame(index=pdf.index))
            feat = _symbol_features(pdf, idf, horizon)
            feat["symbol"] = sym
            feat = feat.reset_index().rename(columns={"index": "date"})
            frames.append(feat)
    if not frames:
        return pd.DataFrame()
    df = pd.concat(frames, ignore_index=True)

    # ghép regime theo date (market-wide, as-of t)
    if not reg.empty:
        df = df.merge(reg, left_on="date", right_index=True, how="left")
        df["reg_trend_up"] = (df["trend"] == "up").astype(float)
        df["reg_trend_down"] = (df["trend"] == "down").astype(float)
        df["reg_breadth"] = pd.to_numeric(df["breadth_pct"], errors="coerce") / 100.0
        df["reg_vs_ma200"] = pd.to_numeric(df["vnindex_vs_ma200_pct"], errors="coerce") / 100.0
        df["reg_vol_high"] = (df["volatility"] == "high").astype(float)
    else:
        for c in ["reg_trend_up", "reg_trend_down", "reg_breadth", "reg_vs_ma200", "reg_vol_high"]:
            df[c] = np.nan

    cols = ["symbol", "date"] + FEATURE_COLS + ["label", "fwd_return"]
    return df[cols].replace([np.inf, -np.inf], np.nan)


def assert_no_leakage(horizon: int) -> None:
    """Kiểm tra cấu trúc: nhãn phải khớp dấu fwd_return; feature không chứa cột tương lai."""
    df = build_dataset(["HPG"], horizon)
    lab = df.dropna(subset=["label", "fwd_return"])
    ok = ((lab["fwd_return"] > 0).astype(float) == lab["label"]).all()
    assert ok, "label không khớp dấu fwd_return"
    assert "fwd_return" not in FEATURE_COLS and "label" not in FEATURE_COLS
    print(f"[leakage] OK — nhãn khớp fwd_return ({len(lab)} hàng HPG), feature không gồm cột tương lai.")
