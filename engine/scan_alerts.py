"""Quét alert_rules sau phiên → tạo alerts_triggered (idempotent, tôn trọng cooldown).

Hỗ trợ condition_json (§10.2 + P2.4 đa điều kiện):
  - price        : { "type":"price", "op":"<=", "value": 60000 }      (value theo ĐỒNG)
  - indicator    : { "type":"indicator", "indicator":"RSI14", "op":"<", "value":30 }
  - cross        : { "type":"cross", "a":"MA50", "b":"MA200", "direction":"above" }
  - volume_spike : { "type":"volume_spike", "factor":2, "vs":"VOL_MA20" }
  - fundamental  : { "type":"fundamental", "field":"pe", "op":"<", "value":15 }   (đọc stock_snapshot)
  - all_of/any_of: { "type":"all_of", "conditions":[ {...}, {...} ] }  (lồng nhau được)
Scope: symbol | watchlist | strategy (cảnh báo khi có tín hiệu mới của chiến lược).

Ghi bằng service_role (bypass RLS) nhưng set đúng user_id chủ rule.
Email do Edge Function `send-alert-emails` gửi (đọc hàng chờ email_sent_at IS NULL).

Dùng:
    python scan_alerts.py
"""
from __future__ import annotations

from datetime import datetime, timezone

import config
import db

_OPS = {
    "<": lambda a, b: a < b, "<=": lambda a, b: a <= b,
    ">": lambda a, b: a > b, ">=": lambda a, b: a >= b,
    "==": lambda a, b: a == b, "=": lambda a, b: a == b,
}


def _latest_session() -> str:
    rows = db.fetch("price_history", "select=date&order=date.desc&limit=1")
    return rows[0]["date"] if rows else None


_FUND_FIELDS = (
    "pe", "pb", "ps", "eps", "roe", "roa", "debt_to_equity", "gross_margin",
    "net_margin", "revenue_growth_yoy", "profit_growth_yoy", "market_cap",
)


def _session_data(symbol: str) -> dict:
    """Lấy 2 phiên gần nhất: close/volume + chỉ báo (wide) + cơ bản (snapshot)."""
    px = db.fetch("price_history", f"select=date,close,volume&symbol=eq.{symbol}&order=date.desc&limit=2")
    if not px:
        return {}
    dates = [r["date"] for r in px]
    inds = db.fetch_all("indicators", f"select=date,indicator_code,value&symbol=eq.{symbol}&date=in.({','.join(dates)})")
    wide: dict[str, dict] = {d: {} for d in dates}
    for r in inds:
        wide[r["date"]][r["indicator_code"]] = float(r["value"]) if r["value"] is not None else None
    cur = {"date": px[0]["date"], "close": _f(px[0]["close"]), "volume": _f(px[0]["volume"]), **wide.get(px[0]["date"], {})}
    prev = None
    if len(px) > 1:
        prev = {"date": px[1]["date"], "close": _f(px[1]["close"]), "volume": _f(px[1]["volume"]), **wide.get(px[1]["date"], {})}
    fund: dict = {}
    snap = db.fetch("stock_snapshot", f"select={','.join(_FUND_FIELDS)}&symbol=eq.{symbol}")
    if snap:
        fund = {k: _f(v) for k, v in snap[0].items()}
    return {"cur": cur, "prev": prev, "fund": fund}


def _f(v):
    try:
        return float(v) if v is not None else None
    except (TypeError, ValueError):
        return None


def _eval(cond: dict, sd: dict) -> tuple[bool, str, dict]:
    cur, prev = sd.get("cur"), sd.get("prev")
    if not cur:
        return False, "", {}
    t = cond.get("type")

    if t == "price":
        op = _OPS.get(cond["op"]); v = cur.get("close")
        if v is None or op is None:
            return False, "", {}
        if op(v, cond["value"]):
            return True, f"Giá {v:,.0f}đ {cond['op']} {cond['value']:,.0f}đ", {"close": v}

    elif t == "indicator":
        code = cond["indicator"]; op = _OPS.get(cond["op"]); v = cur.get(code)
        if v is None or op is None:
            return False, "", {}
        if op(v, cond["value"]):
            return True, f"{code} = {v:.2f} {cond['op']} {cond['value']}", {code: v}

    elif t == "cross":
        if not prev:
            return False, "", {}
        a, b, direction = cond["a"], cond["b"], cond.get("direction", "above")
        a0, b0, a1, b1 = prev.get(a), prev.get(b), cur.get(a), cur.get(b)
        if None in (a0, b0, a1, b1):
            return False, "", {}
        up = a0 <= b0 and a1 > b1
        down = a0 >= b0 and a1 < b1
        if (direction == "above" and up) or (direction == "below" and down):
            arrow = "cắt lên" if direction == "above" else "cắt xuống"
            return True, f"{a} {arrow} {b}", {a: a1, b: b1}

    elif t == "volume_spike":
        vs = cond.get("vs", "VOL_MA20"); factor = cond.get("factor", 2)
        vol = cur.get("volume"); base = cur.get(vs)
        if vol is None or base in (None, 0):
            return False, "", {}
        if vol >= factor * base:
            return True, f"KL {vol:,.0f} ≥ {factor}× {vs} ({base:,.0f})", {"volume": vol, vs: base}

    elif t == "fundamental":
        field = cond.get("field"); op = _OPS.get(cond["op"])
        v = sd.get("fund", {}).get(field)
        if v is None or op is None:
            return False, "", {}
        if op(v, cond["value"]):
            return True, f"{field.upper()} = {v:.2f} {cond['op']} {cond['value']}", {field: v}

    elif t in ("all_of", "any_of"):
        msgs: list[str] = []
        ctx: dict = {}
        hits = 0
        subs = cond.get("conditions", [])
        for sub in subs:
            ok, msg, c = _eval(sub, sd)
            if ok:
                hits += 1
                msgs.append(msg)
                ctx.update(c)
            elif t == "all_of":
                return False, "", {}
        if subs and ((t == "all_of" and hits == len(subs)) or (t == "any_of" and hits > 0)):
            return True, " VÀ ".join(msgs) if t == "all_of" else " HOẶC ".join(msgs), ctx

    return False, "", {}


def _targets(rule: dict) -> list[str]:
    scope = rule["scope"]
    if scope == "symbol" and rule.get("symbol"):
        return [rule["symbol"]]
    if scope == "watchlist":
        rows = db.fetch_all("watchlist", f"select=symbol&user_id=eq.{rule['user_id']}")
        return [r["symbol"] for r in rows]
    return []


def _strategy_signals(rule: dict, latest_date: str) -> list[dict]:
    """Scope=strategy: tín hiệu mới của chiến lược ở phiên mới nhất."""
    sid = rule.get("strategy_id")
    if not sid:
        return []
    return db.fetch_all(
        "signals",
        f"select=id,symbol,signal_type,price_at_signal&strategy_id=eq.{sid}&trigger_date=eq.{latest_date}",
    )


def _cooldown_ok(rule: dict) -> bool:
    last = rule.get("last_triggered_at")
    if not last:
        return True
    last_dt = datetime.fromisoformat(last.replace("Z", "+00:00"))
    hrs = (datetime.now(timezone.utc) - last_dt).total_seconds() / 3600
    return hrs >= rule.get("cooldown_hours", 24)


def main() -> None:
    config.require_credentials()
    latest = _latest_session()
    if not latest:
        print("Chưa có dữ liệu giá.")
        return
    rules = db.fetch_all("alert_rules", "select=*&is_active=eq.true")
    print(f"[alerts] phiên {latest} | {len(rules)} rule active")

    created = 0
    for rule in rules:
        if not _cooldown_ok(rule):
            continue
        new_rows: list[dict] = []

        if rule["scope"] == "strategy":
            for sig in _strategy_signals(rule, latest):
                new_rows.append({
                    "rule_id": rule["id"], "user_id": rule["user_id"], "symbol": sig["symbol"],
                    "trigger_date": latest,
                    "message": f"Tín hiệu {sig['signal_type'].upper()} {sig['symbol']} @ {(_f(sig['price_at_signal']) or 0):,.0f}đ",
                    "context_json": {"signal_type": sig["signal_type"]},
                    "linked_signal_id": sig["id"],
                })
        else:
            for sym in _targets(rule):
                ok, msg, ctx = _eval(rule["condition_json"], _session_data(sym))
                if ok:
                    new_rows.append({
                        "rule_id": rule["id"], "user_id": rule["user_id"], "symbol": sym,
                        "trigger_date": latest,
                        "message": f"{rule['name']}: {msg} (phiên {latest})",
                        "context_json": ctx,
                    })

        if new_rows:
            # idempotent theo (rule_id, symbol, trigger_date)
            db.upsert("alerts_triggered", new_rows, on_conflict="rule_id,symbol,trigger_date")
            created += len(new_rows)
            db.patch("alert_rules", f"id=eq.{rule['id']}",
                     {"last_triggered_at": datetime.now(timezone.utc).isoformat()})
            print(f"  rule '{rule['name']}': {len(new_rows)} cảnh báo")

    print(f"[alerts] xong: {created} alerts_triggered; tổng DB: {db.count('alerts_triggered')}")


if __name__ == "__main__":
    main()
