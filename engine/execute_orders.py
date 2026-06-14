"""Mô phỏng đặt lệnh theo tín hiệu (P3.7) — CHỈ DRY-RUN, KHÔNG đặt lệnh thật.

Dự án là công cụ hỗ trợ quyết định: sinh lệnh GIẢ LẬP để xem chiến lược sẽ hành
động ra sao (phục vụ tối ưu & xếp hạng). KHÔNG có đường nối broker thật.

Rào chắn:
  - Kill switch: chỉ xử lý user có auto_execute_settings.armed=true.
  - Per-strategy: chỉ chiến lược user (owner_type='user') status validated/live, auto_execute=true.
  - Giới hạn cứng TRƯỚC khi (giả lập) đặt: max_order_value, max_position_pct,
    max_open_positions, max_daily_orders, drawdown danh mục. Vượt -> status='rejected'.
  - Idempotent: idempotency_key = strategy_id:signal_id (UNIQUE) -> không trùng.
  - Audit: mọi lệnh ghi broker_orders với risk_check_json.

Dùng:
    python execute_orders.py
    python execute_orders.py --date 2026-04-15
"""
from __future__ import annotations

import argparse
import math
from datetime import datetime, timezone

import config
import db
import broker_adapters

LOT = 100  # lô chẵn sàn VN


def _latest_session(date: str | None) -> str | None:
    if date:
        return date
    rows = db.fetch("price_history", "select=date&order=date.desc&limit=1")
    return rows[0]["date"] if rows else None


def _f(v):
    try:
        return float(v) if v is not None else None
    except (TypeError, ValueError):
        return None


def _latest_close(symbol: str) -> float | None:
    rows = db.fetch("price_history", f"select=close&symbol=eq.{symbol}&order=date.desc&limit=1")
    return _f(rows[0]["close"]) if rows else None


def _orders_today(user_id: str) -> int:
    today = datetime.now(timezone.utc).date().isoformat()
    rows = db.fetch_all(
        "broker_orders",
        f"select=id&user_id=eq.{user_id}&created_at=gte.{today}&status=in.(dry_run,submitted)",
    )
    return len(rows)


def _open_positions(user_id: str) -> list[dict]:
    return db.fetch_all(
        "trade_journal",
        f"select=symbol,quantity,unrealized_pnl,entry_price,entry_fee&user_id=eq.{user_id}&status=eq.open",
    )


def _portfolio_drawdown_pct(opens: list[dict]) -> float:
    """Drawdown thô = -(tổng unrealized_pnl / tổng vốn gốc) %. Dương = đang lỗ."""
    cost = sum((_f(o["entry_price"]) or 0) * (o["quantity"] or 0) + (_f(o.get("entry_fee")) or 0) for o in opens)
    pnl = sum(_f(o.get("unrealized_pnl")) or 0 for o in opens)
    if cost <= 0:
        return 0.0
    return -(pnl / cost) * 100.0


def _size_buy(price: float, prof: dict, max_order_value: float) -> int:
    cap = _f(prof.get("default_capital")) or 0
    pos_pct = _f(prof.get("max_position_pct")) or 0
    budget = min(cap * pos_pct / 100.0, max_order_value)
    if price <= 0 or budget <= 0:
        return 0
    return int(math.floor(budget / price / LOT) * LOT)


def _risk_check(side: str, qty: int, est_value: float, prof: dict, settings: dict,
                opens: list[dict], orders_today: int) -> dict:
    cap = _f(prof.get("default_capital")) or 0
    checks: list[dict] = []

    def add(name, ok, detail):
        checks.append({"check": name, "ok": ok, "detail": detail})

    add("quantity_positive", qty > 0, f"qty={qty}")
    add("max_daily_orders",
        orders_today < settings["max_daily_orders"],
        f"{orders_today}/{settings['max_daily_orders']}")
    add("max_order_value",
        est_value <= _f(settings["max_order_value"]),
        f"{est_value:,.0f} ≤ {_f(settings['max_order_value']):,.0f}")
    add("max_position_pct",
        cap <= 0 or est_value <= cap * (_f(prof.get('max_position_pct')) or 0) / 100.0,
        f"{est_value:,.0f} ≤ {cap * (_f(prof.get('max_position_pct')) or 0) / 100.0:,.0f}")

    if side == "buy":
        max_open = int(_f(prof.get("max_open_positions")) or 0)
        add("max_open_positions", len(opens) < max_open, f"{len(opens)}/{max_open}")
        dd = _portfolio_drawdown_pct(opens)
        max_dd = _f(prof.get("max_portfolio_drawdown_pct")) or 0
        add("portfolio_drawdown", dd < max_dd, f"DD {dd:.1f}% < {max_dd:.1f}%")
    else:  # sell: phải có vị thế mở để bán
        held = sum(o["quantity"] or 0 for o in opens if o["symbol"] == _CURRENT_SYMBOL[0])
        add("has_position", held > 0, f"đang giữ {held}")

    passed = all(c["ok"] for c in checks)
    reason = "" if passed else "; ".join(f"{c['check']}({c['detail']})" for c in checks if not c["ok"])
    return {"passed": passed, "checks": checks, "reason": reason}


_CURRENT_SYMBOL = [""]  # truyền symbol cho _risk_check sell mà không đổi chữ ký nhiều


def _side_from_signal(sig_type: str) -> str:
    return "buy" if sig_type == "buy" else "sell"


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--date", help="phiên xử lý (mặc định phiên mới nhất)")
    args = ap.parse_args()

    config.require_credentials()
    latest = _latest_session(args.date)
    if not latest:
        print("Chưa có dữ liệu giá.")
        return

    armed_users = db.fetch_all("auto_execute_settings", "select=*&armed=eq.true")
    print(f"[execute_orders] phiên {latest} | {len(armed_users)} user ARMED | mô phỏng (dry-run)")

    total_orders = 0
    for settings in armed_users:
        uid = settings["user_id"]
        mode = "dry_run"  # dự án simulation-only — KHÔNG bao giờ đặt lệnh thật
        adapter = broker_adapters.get_adapter()

        prof_rows = db.fetch("profiles", f"select=default_capital,max_position_pct,max_open_positions,max_portfolio_drawdown_pct&id=eq.{uid}")
        if not prof_rows:
            continue
        prof = prof_rows[0]

        strats = db.fetch_all(
            "strategies",
            f"select=id,code,name&owner_type=eq.user&owner_user_id=eq.{uid}"
            f"&auto_execute=eq.true&status=in.(validated,live)",
        )
        if not strats:
            continue

        opens = _open_positions(uid)
        orders_today = _orders_today(uid)
        print(f"  user {uid[:8]} mode={mode} | {len(strats)} chiến lược auto | {len(opens)} vị thế mở | {orders_today} lệnh hôm nay")

        for st in strats:
            sigs = db.fetch_all(
                "signals",
                f"select=id,symbol,signal_type,price_at_signal&strategy_id=eq.{st['id']}&trigger_date=eq.{latest}",
            )
            for sig in sigs:
                idem = f"{st['id']}:{sig['id']}"
                if db.fetch("broker_orders", f"select=id&idempotency_key=eq.{idem}&limit=1"):
                    continue  # đã xử lý tín hiệu này

                side = _side_from_signal(sig["signal_type"])
                price = _f(sig.get("price_at_signal")) or _latest_close(sig["symbol"]) or 0
                _CURRENT_SYMBOL[0] = sig["symbol"]

                if side == "buy":
                    qty = _size_buy(price, prof, _f(settings["max_order_value"]))
                else:
                    qty = sum(o["quantity"] or 0 for o in opens if o["symbol"] == sig["symbol"])
                est_value = qty * price

                rc = _risk_check(side, qty, est_value, prof, settings, opens, orders_today)

                row = {
                    "user_id": uid, "strategy_id": st["id"], "signal_id": sig["id"],
                    "symbol": sig["symbol"], "side": side, "order_type": "limit",
                    "quantity": max(qty, 1), "limit_price": price, "est_value": est_value,
                    "mode": mode, "idempotency_key": idem, "risk_check_json": rc,
                }

                if not rc["passed"]:
                    row["status"] = "rejected"
                    print(f"    [REJECTED] {side} {sig['symbol']} x{qty} — {rc['reason']}")
                else:
                    try:
                        res = adapter.submit_order({
                            "symbol": sig["symbol"], "side": side, "order_type": "limit",
                            "quantity": qty, "limit_price": price, "idempotency_key": idem,
                        })
                        row["status"] = "dry_run"
                        row["broker_ref"] = res.get("broker_ref")
                        row["submitted_at"] = datetime.now(timezone.utc).isoformat()
                        orders_today += 1
                        if side == "buy":
                            opens.append({"symbol": sig["symbol"], "quantity": qty,
                                          "entry_price": price, "entry_fee": 0, "unrealized_pnl": 0})
                        print(f"    [{row['status'].upper()}] {side} {sig['symbol']} x{qty} @ {price:,.0f} → {row['broker_ref']}")
                    except Exception as e:  # noqa: BLE001 — lỗi 1 lệnh không chặn lệnh khác
                        row["status"] = "error"
                        row["error"] = str(e)[:500]
                        print(f"    [ERROR] {side} {sig['symbol']} — {str(e)[:120]}")

                db.upsert("broker_orders", [row], on_conflict="idempotency_key")
                total_orders += 1

    print(f"[execute_orders] xong: {total_orders} lệnh ghi (audit broker_orders)")


if __name__ == "__main__":
    main()
