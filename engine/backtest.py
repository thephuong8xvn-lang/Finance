"""Backtest engine (Phase 1) — tính ĐỦ chi phí & cơ chế thị trường VN.

Tôn trọng (§9.1):
- Phí mua + phí bán + thuế bán 0.1% (trên giá trị bán) + slippage.
- T+2: cổ phiếu mua phiên i chỉ bán được từ phiên i+2.
- Lô chẵn 100, làm tròn khối lượng.
- Vốn hữu hạn + định cỡ vị thế theo max_position_pct.
- KHÔNG look-ahead: tín hiệu phiên T, vào/thoát ở GIÁ MỞ CỬA T+1.

Thoát lệnh: (a) tín hiệu bán → mở cửa phiên kế; (b) chạm stop/target trong phiên
(sau khi đã đủ T+2), ưu tiên kiểm stop trước (thận trọng).
"""
from __future__ import annotations

import math
from datetime import date

import numpy as np

TRADING_DAYS = 252

DEFAULT_FEES = {
    "buy_fee_pct": 0.15,    # phí mua / chiều
    "sell_fee_pct": 0.15,   # phí bán / chiều
    "sell_tax_pct": 0.10,   # thuế bán (bắt buộc VN)
    "slippage_pct": 0.10,   # trượt giá mỗi chiều
}


def simulate(
    prices: dict[str, dict[str, dict]],
    events: dict[str, dict[str, set]],
    dates: list[str],
    initial_capital: float,
    risk: dict,
    fees: dict | None = None,
) -> dict:
    """Mô phỏng 1 chiến lược trên universe. Trả về dict KPI + equity + trades."""
    fees = {**DEFAULT_FEES, **(fees or {})}
    slip = fees["slippage_pct"] / 100.0
    buy_fee_pct = fees["buy_fee_pct"] / 100.0
    sell_fee_pct = fees["sell_fee_pct"] / 100.0
    sell_tax_pct = fees["sell_tax_pct"] / 100.0
    max_pos_pct = float(risk.get("max_position_pct", 10)) / 100.0
    sl_pct = risk.get("stop_loss_pct")
    tp_pct = risk.get("target_pct")

    cash = float(initial_capital)
    positions: dict[str, dict] = {}
    trades: list[dict] = []
    equity_curve: list[dict] = []
    pending_buy: list[str] = []
    pending_sell: list[str] = []
    universe = list(prices.keys())

    def close_position(sym, d, i, exit_price, reason):
        nonlocal cash
        pos = positions.pop(sym)
        qty = pos["qty"]
        gross = exit_price * qty
        sell_fee = gross * sell_fee_pct
        sell_tax = gross * sell_tax_pct
        net_proceeds = gross - sell_fee - sell_tax
        cash += net_proceeds
        entry_cost = pos["entry_price"] * qty + pos["buy_fee"]
        net_pnl = net_proceeds - entry_cost
        trades.append({
            "symbol": sym,
            "entry_date": pos["entry_date"], "entry_price": round(pos["entry_price"], 2),
            "exit_date": d, "exit_price": round(exit_price, 2),
            "quantity": qty,
            "holding_days": i - pos["entry_idx"],
            "gross_pnl": round((exit_price - pos["entry_price"]) * qty, 2),
            "fees": round(pos["buy_fee"] + sell_fee + sell_tax, 2),
            "net_pnl": round(net_pnl, 2),
            "net_pnl_pct": round(net_pnl / entry_cost * 100, 4) if entry_cost else None,
            "exit_reason": reason,
        })

    def open_position(sym, d, i, entry_price):
        nonlocal cash
        cap = min(max_pos_pct * initial_capital, cash)
        qty = math.floor(cap / entry_price / 100) * 100
        # đảm bảo đủ tiền gồm phí mua
        while qty > 0 and entry_price * qty * (1 + buy_fee_pct) > cash:
            qty -= 100
        if qty <= 0:
            return
        buy_fee = entry_price * qty * buy_fee_pct
        cash -= entry_price * qty + buy_fee
        positions[sym] = {
            "qty": qty, "entry_price": entry_price, "entry_idx": i, "entry_date": d,
            "buy_fee": buy_fee, "last_close": entry_price,
            "stop": entry_price * (1 - sl_pct / 100) if sl_pct else None,
            "target": entry_price * (1 + tp_pct / 100) if tp_pct else None,
        }

    for i, d in enumerate(dates):
        # 1) Thực thi lệnh BÁN theo tín hiệu (mở cửa hôm nay), tôn trọng T+2
        still_pending = []
        for sym in pending_sell:
            pos = positions.get(sym)
            if not pos:
                continue
            if i - pos["entry_idx"] < 2:        # chưa đủ T+2 → dời
                still_pending.append(sym); continue
            px = prices[sym].get(d)
            if not px or px.get("open") is None:
                still_pending.append(sym); continue
            close_position(sym, d, i, px["open"] * (1 - slip), "signal_exit")
        pending_sell = still_pending

        # 2) Thực thi lệnh MUA (mở cửa hôm nay)
        for sym in pending_buy:
            if sym in positions:
                continue
            px = prices[sym].get(d)
            if not px or px.get("open") is None:
                continue
            open_position(sym, d, i, px["open"] * (1 + slip))
        pending_buy = []

        # 3) Stop/target trong phiên (chỉ khi đã đủ T+2)
        for sym in list(positions.keys()):
            pos = positions[sym]
            if i - pos["entry_idx"] < 2:
                continue
            px = prices[sym].get(d)
            if not px:
                continue
            lo, hi = px.get("low"), px.get("high")
            if pos["stop"] and lo is not None and lo <= pos["stop"]:
                close_position(sym, d, i, pos["stop"], "hit_stop")
            elif pos["target"] and hi is not None and hi >= pos["target"]:
                close_position(sym, d, i, pos["target"], "hit_target")

        # 4) Định giá danh mục cuối phiên
        holdings = 0.0
        for sym, pos in positions.items():
            px = prices[sym].get(d)
            if px and px.get("close") is not None:
                pos["last_close"] = px["close"]
            holdings += pos["qty"] * pos["last_close"]
        equity_curve.append({"date": d, "equity": round(cash + holdings, 2)})

        # 5) Đọc tín hiệu phiên hôm nay → xếp hàng cho phiên kế (không look-ahead)
        for sym in universe:
            ev = events.get(sym, {})
            if d in ev.get("sell", ()) and sym in positions and sym not in pending_sell:
                pending_sell.append(sym)
            if d in ev.get("buy", ()) and sym not in positions and sym not in pending_buy:
                pending_buy.append(sym)

    # Đóng các vị thế còn mở ở phiên cuối (giá đóng cửa)
    last_i = len(dates) - 1
    last_d = dates[last_i]
    for sym in list(positions.keys()):
        close_position(sym, last_d, last_i, positions[sym]["last_close"], "end_of_period")
    equity_curve[-1]["equity"] = round(cash, 2)

    return _kpis(equity_curve, trades, initial_capital, dates, fees)


def _kpis(equity_curve, trades, initial_capital, dates, fees) -> dict:
    eq = np.array([e["equity"] for e in equity_curve], dtype=float)
    final = float(eq[-1]) if len(eq) else initial_capital
    total_return_pct = (final / initial_capital - 1) * 100

    d0 = date.fromisoformat(dates[0]); d1 = date.fromisoformat(dates[-1])
    years = max((d1 - d0).days / 365.25, 1e-9)
    cagr_pct = ((final / initial_capital) ** (1 / years) - 1) * 100 if final > 0 else -100.0

    rets = np.diff(eq) / eq[:-1] if len(eq) > 1 else np.array([0.0])
    rets = rets[np.isfinite(rets)]
    sharpe = (rets.mean() / rets.std() * math.sqrt(TRADING_DAYS)) if rets.std() > 0 else 0.0

    peak = np.maximum.accumulate(eq)
    dd = (eq - peak) / peak
    max_dd_pct = float(dd.min() * 100) if len(dd) else 0.0

    n = len(trades)
    wins = [t for t in trades if t["net_pnl"] > 0]
    losses = [t for t in trades if t["net_pnl"] < 0]
    win_rate = len(wins) / n * 100 if n else 0.0
    gross_profit = sum(t["net_pnl"] for t in wins)
    gross_loss = abs(sum(t["net_pnl"] for t in losses))
    profit_factor = (gross_profit / gross_loss) if gross_loss > 0 else (None if gross_profit == 0 else 999.0)
    avg_holding = float(np.mean([t["holding_days"] for t in trades])) if n else 0.0

    return {
        "total_return_pct": round(total_return_pct, 4),
        "cagr_pct": round(cagr_pct, 4),
        "sharpe_ratio": round(float(sharpe), 4),
        "max_drawdown_pct": round(max_dd_pct, 4),
        "win_rate_pct": round(win_rate, 4),
        "profit_factor": round(profit_factor, 4) if profit_factor is not None else None,
        "total_trades": n,
        "avg_holding_days": round(avg_holding, 4),
        "equity_curve": equity_curve,
        "trades": trades,
        "fees_config": fees,
    }


def overfit_warning(kpi: dict) -> bool:
    """Cờ nghi overfit: quá ít lệnh hoặc Sharpe đẹp bất thường (§9.2)."""
    if kpi["total_trades"] < 30:
        return True
    if kpi["sharpe_ratio"] >= 3.0:
        return True
    if kpi["win_rate_pct"] >= 85 and kpi["total_trades"] < 50:
        return True
    return False
