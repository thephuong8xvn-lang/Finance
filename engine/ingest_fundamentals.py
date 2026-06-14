"""Step P2.2 — Nạp chỉ số cơ bản theo quý -> bảng `fundamentals`.

Nguồn (vnstock community — giới hạn 4 kỳ gần nhất/lần gọi, tích lũy dần):
- KBS `ratio`: P/E, P/B, P/S, EPS trailing, ROE/ROA TTM, biên LN, D/E,
  tăng trưởng doanh thu/LNST YoY.
- VCI `income_statement`: doanh thu thuần + LNST cổ đông cty mẹ (tỷ đồng).
- market_cap: outstanding_shares (price_board) × giá đóng cửa mới nhất.

Dùng:
    python ingest_fundamentals.py              # nhóm VN30
    python ingest_fundamentals.py --symbols HPG,VNM
    python ingest_fundamentals.py --all        # mọi mã active (chậm)
"""
from __future__ import annotations

import argparse
import time
import warnings

warnings.filterwarnings("ignore")

import config
import db

# item_id (KBS ratio) -> cột fundamentals
_KBS_MAP = {
    "trailing_eps": "eps",
    "pe_ratio": "pe",
    "pb_ratio": "pb",
    "ps_ratio": "ps",
    "roe_trailling": "roe",
    "roa_trailling": "roa",
    "gross_margin": "gross_margin",
    "net_margin": "net_margin",
    "debt_to_equity": "debt_to_equity",
    "net_revenue": "revenue_growth_yoy",  # item "Tăng trưởng doanh thu thuần"
    "profit_after_tax_for_shareholders_of_the_parent_company": "profit_growth_yoy",
}

_SLEEP = 3.2  # guest = 20 req/phút; vượt là vnstock kill process
_RATE_WAIT = 65.0


def _with_retry(fn, *args):
    """Gọi nguồn, nếu dính rate-limit (vnstock có thể raise SystemExit) thì chờ rồi thử lại."""
    for attempt in (1, 2, 3):
        try:
            return fn(*args)
        except BaseException as e:  # noqa: BLE001 — vnstock raise SystemExit khi rate-limit
            if attempt == 3 or isinstance(e, KeyboardInterrupt):
                raise
            print(f"[fundamentals] rate-limit/lỗi nguồn ({repr(e)[:80]}), chờ {_RATE_WAIT:.0f}s...")
            time.sleep(_RATE_WAIT)
    return None


def _norm_period(col: str) -> str | None:
    """'2026-Q1' -> '2026Q1'; bỏ cột restated trùng kỳ ('2025-Q4_1')."""
    col = str(col).strip()
    if "_" in col:
        return None
    return col.replace("-", "") if "-Q" in col else None


def _num(v) -> float | None:
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return None if f != f else f  # NaN


def fetch_kbs_ratio(symbol: str) -> dict[str, dict]:
    """{period: {cột: giá_trị}} từ KBS ratio (wide: item × kỳ)."""
    from vnstock.api.financial import Finance

    df = Finance(symbol=symbol, source="KBS", show_log=False).ratio(period="quarter")
    out: dict[str, dict] = {}
    period_cols = [c for c in df.columns if c not in ("item", "item_id")]
    for _, r in df.iterrows():
        field = _KBS_MAP.get(str(r["item_id"]))
        if not field:
            continue
        for col in period_cols:
            period = _norm_period(col)
            if not period:
                continue
            val = _num(r[col])
            if val is not None:
                out.setdefault(period, {})[field] = val
    return out


def fetch_vci_income(symbol: str) -> dict[str, dict]:
    """{period: {revenue, net_profit}} (tỷ đồng) từ VCI income_statement.

    VCI trả giá trị theo ĐỒNG -> /1e9 ra tỷ đồng. Item: 'Net sales' (doanh thu
    thuần) + 'Attributable to parent company' (LNST cổ đông cty mẹ).
    """
    from vnstock.api.financial import Finance

    df = Finance(symbol=symbol, source="VCI", show_log=False).income_statement(
        period="quarter", lang="en"
    )
    period_cols = [c for c in df.columns if c not in ("item", "item_en", "item_id")]
    rev_row = rev_fallback = npat_row = None
    for _, r in df.iterrows():
        name = str(r.get("item_en", "")).strip().lower()
        if name == "net sales":  # doanh thu thuần — ưu tiên
            rev_row = r
        elif rev_fallback is None and name == "sales":
            rev_fallback = r
        if npat_row is None and name == "attributable to parent company":
            npat_row = r
    if rev_row is None:
        rev_row = rev_fallback
    out: dict[str, dict] = {}
    for col in period_cols:
        period = _norm_period(col)
        if not period:
            continue
        d: dict = {}
        if rev_row is not None and _num(rev_row[col]) is not None:
            d["revenue"] = round(_num(rev_row[col]) / 1e9, 2)
        if npat_row is not None and _num(npat_row[col]) is not None:
            d["net_profit"] = round(_num(npat_row[col]) / 1e9, 2)
        if d:
            out[period] = d
    return out


def latest_close(symbol: str) -> float | None:
    rows = db.fetch("price_history", f"select=close&symbol=eq.{symbol}&order=date.desc&limit=1")
    return _num(rows[0]["close"]) if rows else None


def main() -> None:
    config.require_credentials()
    ap = argparse.ArgumentParser()
    ap.add_argument("--symbols", help="danh sách mã, phẩy ngăn cách")
    ap.add_argument("--all", action="store_true", help="mọi mã active")
    args = ap.parse_args()

    if args.symbols:
        symbols = [s.strip().upper() for s in args.symbols.split(",") if s.strip()]
    elif args.all:
        symbols = sorted(
            s["symbol"]
            for s in db.fetch_all("symbols", "select=symbol&is_active=eq.true")
        )
    else:  # mặc định VN30
        symbols = sorted(
            s["symbol"]
            for s in db.fetch_all(
                "symbols", "select=symbol&index_membership=cs.{VN30}"
            )
        )
    print(f"[fundamentals] {len(symbols)} mã: {symbols[:10]}{'...' if len(symbols) > 10 else ''}")

    shares = {
        s["symbol"]: _num(s.get("outstanding_shares"))
        for s in db.fetch_all("symbols", "select=symbol,outstanding_shares")
    }

    total = 0
    for i, sym in enumerate(symbols, 1):
        try:
            periods = _with_retry(fetch_kbs_ratio, sym)
            time.sleep(_SLEEP)
            for period, d in _with_retry(fetch_vci_income, sym).items():
                periods.setdefault(period, {}).update(d)
            time.sleep(_SLEEP)
        except KeyboardInterrupt:
            raise
        except BaseException as e:  # noqa: BLE001
            print(f"[fundamentals] {sym} LỖI nguồn: {repr(e)[:150]}")
            continue
        if not periods:
            print(f"[fundamentals] {sym}: không có dữ liệu")
            continue

        # market_cap (tỷ đồng) cho kỳ mới nhất — giá hiện tại × số CP lưu hành
        newest = max(periods)
        n_shares, close = shares.get(sym), latest_close(sym)
        if n_shares and close:
            periods[newest]["market_cap"] = round(n_shares * close / 1e9, 2)

        rows = [
            {"symbol": sym, "period": p, "period_type": "quarter", **vals}
            for p, vals in periods.items()
        ]
        total += db.upsert("fundamentals", rows, on_conflict="symbol,period")
        if i % 5 == 0 or i == len(symbols):
            print(f"[fundamentals] {i}/{len(symbols)} mã, {total} row")

    print(f"[fundamentals] xong: {total} row upsert; tổng trong DB: {db.count('fundamentals')}")


if __name__ == "__main__":
    main()
