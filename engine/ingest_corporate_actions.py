"""Step P2.2 — Nạp sự kiện quyền (cổ tức/phát hành) -> bảng `corporate_actions`.

Nguồn: vnstock Company.events (VCI). Chỉ giữ sự kiện có ngày GDKHQ (exright_date)
thuộc nhóm cổ tức/phát hành; bỏ giao dịch nội bộ, ĐHCĐ...

Dùng:
    python ingest_corporate_actions.py            # nhóm VN30
    python ingest_corporate_actions.py --symbols HPG,VNM
    python ingest_corporate_actions.py --all
"""
from __future__ import annotations

import argparse
import time
import warnings

warnings.filterwarnings("ignore")

import config
import db

_SLEEP = 3.2  # guest = 20 req/phút
_RATE_WAIT = 65.0


def _num(v) -> float | None:
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return None if f != f else f


def _classify(title_en: str, value_per_share, ratio) -> str | None:
    """Map sự kiện VCI -> corporate_actions.type."""
    t = (title_en or "").lower()
    if "cash dividend" in t or (value_per_share and not ratio):
        return "cash_dividend"
    if "stock dividend" in t or "bonus" in t:
        return "stock_dividend"
    if "split" in t:
        return "stock_split"
    if "right" in t or "issue" in t:
        return "rights_issue"
    return None


def fetch_actions(symbol: str) -> list[dict]:
    from vnstock.api.company import Company

    df = Company(symbol=symbol, source="VCI", show_log=False).events()
    if df is None or len(df) == 0:
        return []
    rows: list[dict] = []
    for _, r in df.iterrows():
        ex = r.get("exright_date")
        if ex is None or str(ex) in ("nan", "NaT", ""):
            continue
        value = _num(r.get("value_per_share"))
        ratio = _num(r.get("exercise_ratio"))
        typ = _classify(str(r.get("event_title_en") or ""), value, ratio)
        if not typ:
            continue
        rows.append(
            {
                "symbol": symbol,
                "ex_date": str(ex)[:10],
                "type": typ,
                "ratio": ratio,
                "value": value,
                "note": str(r.get("event_title_vi") or "")[:300] or None,
            }
        )
    # khử trùng lặp trong cùng payload (unique symbol+ex_date+type)
    seen: set[tuple] = set()
    out = []
    for row in rows:
        key = (row["symbol"], row["ex_date"], row["type"])
        if key not in seen:
            seen.add(key)
            out.append(row)
    return out


def main() -> None:
    config.require_credentials()
    ap = argparse.ArgumentParser()
    ap.add_argument("--symbols", help="danh sách mã, phẩy ngăn cách")
    ap.add_argument("--all", action="store_true")
    args = ap.parse_args()

    if args.symbols:
        symbols = [s.strip().upper() for s in args.symbols.split(",") if s.strip()]
    elif args.all:
        symbols = sorted(
            s["symbol"] for s in db.fetch_all("symbols", "select=symbol&is_active=eq.true")
        )
    else:
        symbols = sorted(
            s["symbol"]
            for s in db.fetch_all("symbols", "select=symbol&index_membership=cs.{VN30}")
        )
    print(f"[corp-actions] {len(symbols)} mã")

    total = 0
    for i, sym in enumerate(symbols, 1):
        rows = None
        for attempt in (1, 2, 3):
            try:
                rows = fetch_actions(sym)
                break
            except KeyboardInterrupt:
                raise
            except BaseException as e:  # noqa: BLE001 — vnstock raise SystemExit khi rate-limit
                if attempt == 3:
                    print(f"[corp-actions] {sym} LỖI: {repr(e)[:150]}")
                else:
                    print(f"[corp-actions] rate-limit/lỗi ({repr(e)[:80]}), chờ {_RATE_WAIT:.0f}s...")
                    time.sleep(_RATE_WAIT)
        if rows is None:
            continue
        if rows:
            total += db.upsert("corporate_actions", rows, on_conflict="symbol,ex_date,type")
        time.sleep(_SLEEP)
        if i % 5 == 0 or i == len(symbols):
            print(f"[corp-actions] {i}/{len(symbols)} mã, {total} row")

    print(f"[corp-actions] xong; tổng trong DB: {db.count('corporate_actions')}")


if __name__ == "__main__":
    main()
