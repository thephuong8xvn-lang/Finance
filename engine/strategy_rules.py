"""Luật sinh tín hiệu từ chiến lược (Phase 1: rule-based, truy vết được).

Mỗi sự kiện trả về dict:
    { trigger_date, signal_type, rationale, snapshot } (chưa gồm stop/target/confidence)
Hàm build_signal() bổ sung risk (stop/target) + confidence từ cờ CE/FL/LOW_LIQ.
"""
from __future__ import annotations

import math
from datetime import date, timedelta

import numpy as np
import pandas as pd

# Các code chỉ báo đưa vào snapshot_json (audit) nếu có mặt
_SNAPSHOT_CODES = [
    "MA20", "MA50", "MA200", "EMA12", "EMA26", "RSI14",
    "MACD", "MACD_SIGNAL", "MACD_HIST", "BB_UPPER", "BB_MID", "BB_LOWER",
    "VOL_MA20", "ATR14", "CE", "FL", "LOW_LIQ",
]


def _num(v) -> float | None:
    if v is None:
        return None
    try:
        f = float(v)
        return None if math.isnan(f) else f
    except (TypeError, ValueError):
        return None


def _snapshot(row: pd.Series) -> dict:
    snap: dict = {}
    close = _num(row.get("close"))
    vol = _num(row.get("volume"))
    if close is not None:
        snap["close"] = close
    if vol is not None:
        snap["volume"] = vol
    for code in _SNAPSHOT_CODES:
        v = _num(row.get(code))
        if v is not None:
            snap[code] = v
    return snap


def _confidence(snap: dict) -> str:
    """Hạ độ tin cậy khi thanh khoản thấp hoặc đang trần/sàn (§6.4 / §8.3)."""
    if snap.get("LOW_LIQ") == 1:
        return "low"
    if snap.get("CE") == 1 or snap.get("FL") == 1:
        return "medium"
    return "high"


def _passes_filters(config: dict, row: pd.Series, exchange: str) -> bool:
    for f in config.get("filters", []):
        field, op, val = f.get("field"), f.get("op"), f.get("value")
        if field == "avg_value_20d":  # GTGD 20 phiên TB (tỷ đồng) — proxy turnover
            avg = _num(row.get("avg_turnover_20"))
            if avg is None:
                return False
            avg_ty = avg / 1e9
            if op == ">=" and not (avg_ty >= val):
                return False
        elif field == "exchange":
            if op == "in" and exchange not in val:
                return False
    return True


def detect_events(strategy_code: str, config: dict, df: pd.DataFrame, exchange: str) -> list[dict]:
    """df: index tăng theo date, cột gồm close/volume + các indicator_code + avg_turnover_20."""
    rule_entry = config.get("entry", {}).get("rule")
    rule_exit = config.get("exit", {}).get("rule")
    events: list[dict] = []
    idx = df.index.tolist()

    for i in range(1, len(df)):
        cur, prev = df.iloc[i], df.iloc[i - 1]
        d = idx[i]

        # ----- ENTRY (buy) -----
        entry_hit = False
        rationale = ""
        if rule_entry == "cross_above":
            fast, slow = config["entry"]["fast"], config["entry"]["slow"]
            f0, s0, f1, s1 = (_num(prev.get(fast)), _num(prev.get(slow)),
                              _num(cur.get(fast)), _num(cur.get(slow)))
            if None not in (f0, s0, f1, s1) and f0 <= s0 and f1 > s1:
                entry_hit = True
                rsi = _num(cur.get("RSI14"))
                rationale = (f"{fast} ({f1:,.0f}) cắt lên {slow} ({s1:,.0f}) — golden cross"
                             + (f"; RSI {rsi:.0f}" if rsi is not None else ""))
        elif rule_entry == "rsi_cross_up":
            ind, th = config["entry"]["indicator"], config["entry"]["threshold"]
            r0, r1 = _num(prev.get(ind)), _num(cur.get(ind))
            if None not in (r0, r1) and r0 < th and r1 >= th:
                entry_hit = True
                rationale = f"{ind} bật lên khỏi {th} ({r0:.0f}→{r1:.0f}) — thoát vùng quá bán"
        elif rule_entry == "macd_cross_up":
            m0, s0 = _num(prev.get("MACD")), _num(prev.get("MACD_SIGNAL"))
            m1, s1 = _num(cur.get("MACD")), _num(cur.get("MACD_SIGNAL"))
            if None not in (m0, s0, m1, s1) and m0 <= s0 and m1 > s1:
                entry_hit = True
                rationale = f"MACD ({m1:,.0f}) cắt lên đường tín hiệu ({s1:,.0f})"
        elif rule_entry == "bb_bounce":
            c0, b0 = _num(prev.get("close")), _num(prev.get("BB_LOWER"))
            c1, b1 = _num(cur.get("close")), _num(cur.get("BB_LOWER"))
            if None not in (c0, b0, c1, b1) and c0 < b0 and c1 >= b1:
                entry_hit = True
                rationale = f"Giá bật lại từ dải Bollinger dưới ({b1:,.0f})"
        elif rule_entry == "volume_breakout":
            factor = config["entry"].get("factor", 2)
            vol, base = _num(cur.get("volume")), _num(cur.get("VOL_MA20"))
            c0, c1 = _num(prev.get("close")), _num(cur.get("close"))
            if (None not in (vol, base, c0, c1) and base > 0
                    and vol >= factor * base and c1 > c0):
                entry_hit = True
                rationale = f"KL đột biến {vol:,.0f} ≥ {factor}× VOL_MA20, giá tăng {((c1/c0-1)*100):.1f}%"

        if entry_hit and _passes_filters(config, cur, exchange):
            events.append({"trigger_date": d, "signal_type": "buy",
                           "rationale": rationale, "snapshot": _snapshot(cur)})
            continue

        # ----- EXIT (sell) -----
        exit_hit = False
        if rule_exit == "cross_below":
            fast, slow = config["exit"]["fast"], config["exit"]["slow"]
            f0, s0, f1, s1 = (_num(prev.get(fast)), _num(prev.get(slow)),
                              _num(cur.get(fast)), _num(cur.get(slow)))
            if None not in (f0, s0, f1, s1) and f0 >= s0 and f1 < s1:
                exit_hit = True
                rationale = f"{fast} cắt xuống {slow} — death cross"
        elif rule_exit == "rsi_cross_down":
            ind, th = config["exit"]["indicator"], config["exit"]["threshold"]
            r0, r1 = _num(prev.get(ind)), _num(cur.get(ind))
            if None not in (r0, r1) and r0 > th and r1 <= th:
                exit_hit = True
                rationale = f"{ind} cắt xuống {th} ({r0:.0f}→{r1:.0f}) — chốt vùng quá mua"
        elif rule_exit == "macd_cross_down":
            m0, s0 = _num(prev.get("MACD")), _num(prev.get("MACD_SIGNAL"))
            m1, s1 = _num(cur.get("MACD")), _num(cur.get("MACD_SIGNAL"))
            if None not in (m0, s0, m1, s1) and m0 >= s0 and m1 < s1:
                exit_hit = True
                rationale = f"MACD cắt xuống đường tín hiệu ({s1:,.0f})"
        elif rule_exit == "bb_upper_exit":
            c0, b0 = _num(prev.get("close")), _num(prev.get("BB_UPPER"))
            c1, b1 = _num(cur.get("close")), _num(cur.get("BB_UPPER"))
            if None not in (c0, b0, c1, b1) and c0 <= b0 and c1 > b1:
                exit_hit = True
                rationale = f"Giá vượt dải Bollinger trên ({b1:,.0f}) — chốt lời"

        if exit_hit:
            events.append({"trigger_date": d, "signal_type": "sell",
                           "rationale": rationale, "snapshot": _snapshot(cur)})

    return events


def build_signal(strategy_id: str, symbol: str, event: dict, config: dict,
                 latest_date: date) -> dict:
    """Hoàn thiện 1 row signals: stop/target từ risk, confidence từ cờ, status."""
    snap = event["snapshot"]
    close = snap.get("close")
    risk = config.get("risk", {})
    stop = target = None
    if event["signal_type"] == "buy" and close:
        sl_pct = risk.get("stop_loss_pct")
        tp_pct = risk.get("target_pct")
        if sl_pct is not None:
            stop = round(close * (1 - sl_pct / 100.0))
        if tp_pct is not None:
            target = round(close * (1 + tp_pct / 100.0))

    d = event["trigger_date"]
    d_date = d if isinstance(d, date) else date.fromisoformat(str(d)[:10])
    status = "active" if d_date >= (latest_date - timedelta(days=30)) else "expired"

    return {
        "strategy_id": strategy_id,
        "symbol": symbol,
        "signal_type": event["signal_type"],
        "trigger_date": d_date.isoformat(),
        "price_at_signal": close,
        "suggested_stop_loss": stop,
        "suggested_target": target,
        "confidence": _confidence(snap),
        "rationale": event["rationale"],
        "snapshot_json": snap,
        "status": status,
    }
