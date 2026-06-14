"""Tính chỉ báo kỹ thuật từ adj_close (long-format) — khớp TradingView.

Quy ước khớp TradingView:
- EMA: seed bằng SMA(n) ở phiên thứ n (giống ta.ema của Pine).
- RSI/ATR: dùng Wilder RMA (ta.rma) — seed SMA(n).
- Bollinger: stdev quần thể (ddof=0), basis = SMA20, hệ số 2.

Đặc thù VN:
- Cờ CE/FL: %thay đổi so phiên trước chạm sát biên độ sàn (HOSE 7 / HNX 10 / UPCOM 15).
- Cờ LOW_LIQ: GTGD 20 phiên trung bình (volume×close) < ngưỡng.
"""
from __future__ import annotations

import numpy as np
import pandas as pd

# Ngưỡng thanh khoản thấp: GTGD 20 phiên TB < 1 tỷ đồng → low_liquidity
LOW_LIQ_THRESHOLD_VND = 1_000_000_000.0
# Khoảng đệm biên độ (điểm %) để bắt phiên trần/sàn dù làm tròn bước giá
BAND_EPS_PCT = 0.3


def _ema(series: pd.Series, n: int) -> pd.Series:
    """EMA seed bằng SMA(n), bỏ qua NaN ở đầu (khớp Pine ta.ema)."""
    s = series.to_numpy(dtype=float)
    out = np.full(len(s), np.nan)
    valid = np.where(~np.isnan(s))[0]
    if len(valid) < n:
        return pd.Series(out, index=series.index)
    start = valid[0]
    seg = s[start:]
    o = np.full(len(seg), np.nan)
    alpha = 2.0 / (n + 1.0)
    o[n - 1] = seg[:n].mean()
    for i in range(n, len(seg)):
        o[i] = alpha * seg[i] + (1 - alpha) * o[i - 1]
    out[start:] = o
    return pd.Series(out, index=series.index)


def _rma(series: pd.Series, n: int) -> pd.Series:
    """Wilder RMA seed bằng SMA(n) (khớp Pine ta.rma)."""
    s = series.to_numpy(dtype=float)
    out = np.full(len(s), np.nan)
    valid = np.where(~np.isnan(s))[0]
    if len(valid) < n:
        return pd.Series(out, index=series.index)
    start = valid[0]
    seg = s[start:]
    o = np.full(len(seg), np.nan)
    o[n - 1] = seg[:n].mean()
    for i in range(n, len(seg)):
        o[i] = (o[i - 1] * (n - 1) + seg[i]) / n
    out[start:] = o
    return pd.Series(out, index=series.index)


def _rsi(close: pd.Series, n: int = 14) -> pd.Series:
    delta = close.diff()
    gain = delta.clip(lower=0)
    loss = -delta.clip(upper=0)
    avg_gain = _rma(gain, n)
    avg_loss = _rma(loss, n)
    rs = avg_gain / avg_loss.replace(0, np.nan)
    rsi = 100 - 100 / (1 + rs)
    # khi avg_loss = 0 → RSI = 100
    rsi[avg_loss == 0] = 100.0
    return rsi


def _atr(high: pd.Series, low: pd.Series, close: pd.Series, n: int = 14) -> pd.Series:
    prev_close = close.shift(1)
    tr = pd.concat(
        [(high - low), (high - prev_close).abs(), (low - prev_close).abs()], axis=1
    ).max(axis=1)
    return _rma(tr, n)


def compute(df: pd.DataFrame, price_limit_pct: float) -> pd.DataFrame:
    """Nhận DataFrame 1 mã (cột: date, high, low, close, adj_close, volume),
    đã sort tăng theo date. Trả về DataFrame long-format: date, indicator_code, value.
    """
    df = df.sort_values("date").reset_index(drop=True)
    c = df["adj_close"].astype(float)
    vol = df["volume"].astype(float)

    feats: dict[str, pd.Series] = {}
    feats["MA20"] = c.rolling(20).mean()
    feats["MA50"] = c.rolling(50).mean()
    feats["MA200"] = c.rolling(200).mean()
    feats["EMA12"] = _ema(c, 12)
    feats["EMA26"] = _ema(c, 26)
    feats["RSI14"] = _rsi(c, 14)

    macd = feats["EMA12"] - feats["EMA26"]
    macd_signal = _ema(macd, 9)
    feats["MACD"] = macd
    feats["MACD_SIGNAL"] = macd_signal
    feats["MACD_HIST"] = macd - macd_signal

    basis = c.rolling(20).mean()
    dev = c.rolling(20).std(ddof=0)  # stdev quần thể (khớp TradingView)
    feats["BB_MID"] = basis
    feats["BB_UPPER"] = basis + 2 * dev
    feats["BB_LOWER"] = basis - 2 * dev

    feats["VOL_MA20"] = vol.rolling(20).mean()
    feats["ATR14"] = _atr(
        df["high"].astype(float), df["low"].astype(float), c, 14
    )

    # ----- Cờ đặc thù VN -----
    pct_change = c.pct_change() * 100.0
    band = float(price_limit_pct) - BAND_EPS_PCT
    ce = (pct_change >= band).astype(float)
    fl = (pct_change <= -band).astype(float)

    turnover = vol * c  # GTGD xấp xỉ theo đồng
    avg_turnover_20 = turnover.rolling(20).mean()
    low_liq = (avg_turnover_20 < LOW_LIQ_THRESHOLD_VND).astype(float)

    # build long-format
    out_rows = []
    dates = df["date"].tolist()
    for code, series in feats.items():
        arr = series.to_numpy(dtype=float)
        for i, v in enumerate(arr):
            if v is None or (isinstance(v, float) and np.isnan(v)):
                continue
            out_rows.append((dates[i], code, round(float(v), 4)))

    # cờ chỉ ghi khi = 1 (vắng mặt = 0)
    for code, series in (("CE", ce), ("FL", fl), ("LOW_LIQ", low_liq)):
        arr = series.to_numpy(dtype=float)
        for i, v in enumerate(arr):
            if v == 1.0:
                out_rows.append((dates[i], code, 1.0))

    return pd.DataFrame(out_rows, columns=["date", "indicator_code", "value"])
