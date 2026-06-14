"""Step P2.10 (tùy chọn) — Polling giá trong phiên -> bảng `intraday_quotes`.

Nguồn: vnstock Trading.price_board (VCI). Giá trả SẴN theo đồng (KHÔNG ×1000).
Upsert snapshot mới nhất mỗi mã (PK symbol). EOD vẫn là nguồn sự thật cho
chỉ báo/tín hiệu — bảng này chỉ phục vụ nhãn realtime ở bảng giá.

Dùng:
    python poll_intraday.py --group VN30                # lặp 15s trong giờ GD
    python poll_intraday.py --group VN30 --once         # 1 vòng (test/verify)
    python poll_intraday.py --symbols HPG,VNM --interval 15 --duration 120
    python poll_intraday.py --group VN30 --force        # bỏ kiểm tra giờ GD
"""
from __future__ import annotations

import argparse
import time
import warnings
from datetime import datetime, time as dtime, timezone, timedelta

warnings.filterwarnings("ignore")

import config
import db

_BATCH = 100
_VN_TZ = timezone(timedelta(hours=7))


def _num(v) -> float | None:
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return None if f != f else f


def _col(row, group: str, name: str):
    try:
        return row[(group, name)]
    except KeyError:
        return None


def _parse_ts(raw) -> str:
    """sending_time dạng '20260612 01:43:23.706' (giờ VN) -> ISO timestamptz."""
    try:
        dt = datetime.strptime(str(raw).strip(), "%Y%m%d %H:%M:%S.%f")
        return dt.replace(tzinfo=_VN_TZ).isoformat()
    except (TypeError, ValueError):
        try:
            dt = datetime.strptime(str(raw).strip(), "%Y%m%d %H:%M:%S")
            return dt.replace(tzinfo=_VN_TZ).isoformat()
        except (TypeError, ValueError):
            return datetime.now(_VN_TZ).isoformat()


def _in_trading_hours() -> bool:
    now = datetime.now(_VN_TZ)
    if now.weekday() >= 5:  # T7/CN
        return False
    # phiên HOSE: 09:00–11:30, 13:00–15:00 (gộp khung 09:00–15:00 cho đơn giản)
    return dtime(9, 0) <= now.time() <= dtime(15, 0)


def _resolve_symbols(args) -> list[str]:
    if args.symbols:
        return [s.strip().upper() for s in args.symbols.split(",") if s.strip()]
    if args.group:
        from data_sources import get_data_source

        syms = get_data_source().group_symbols(args.group) or []
        if syms:
            return syms
        print(f"[intraday] nhóm {args.group} rỗng, fallback DB active")
    return sorted(
        s["symbol"] for s in db.fetch_all("symbols", "select=symbol&is_active=eq.true")
    )


def poll_once(symbols: list[str], trading) -> int:
    rows: list[dict] = []
    for i in range(0, len(symbols), _BATCH):
        chunk = symbols[i : i + _BATCH]
        pb = None
        for attempt in (1, 2, 3):
            try:
                pb = trading.price_board(symbols_list=chunk)
                break
            except KeyboardInterrupt:
                raise
            except BaseException as e:  # noqa: BLE001 — vnstock raise SystemExit khi rate-limit
                if attempt == 3:
                    print(f"[intraday] batch {i // _BATCH + 1} LỖI: {repr(e)[:120]}")
                else:
                    time.sleep(30)
        if pb is None:
            continue
        for _, r in pb.iterrows():
            sym = str(_col(r, "listing", "symbol") or "").strip().upper()
            if not sym:
                continue
            price = _num(_col(r, "match", "match_price"))
            ref = _num(_col(r, "match", "reference_price")) or _num(_col(r, "listing", "ref_price"))
            ceil = _num(_col(r, "match", "ceiling_price")) or _num(_col(r, "listing", "ceiling"))
            flr = _num(_col(r, "match", "floor_price")) or _num(_col(r, "listing", "floor"))
            vol = _num(_col(r, "match", "accumulated_volume"))
            bid = _num(_col(r, "bid_ask", "bid_1_price"))
            ask = _num(_col(r, "bid_ask", "ask_1_price"))
            ts = _parse_ts(_col(r, "match", "sending_time") or _col(r, "listing", "sending_time"))
            change_pct = round((price - ref) / ref * 100, 2) if price is not None and ref else None
            rows.append({
                "symbol": sym, "ts": ts, "price": price,
                "ref_price": ref, "ceil_price": ceil, "floor_price": flr,
                "change_pct": change_pct,
                "total_volume": int(vol) if vol is not None else None,
                "bid_price": bid, "ask_price": ask,
            })
    return db.upsert("intraday_quotes", rows, on_conflict="symbol")


def main() -> None:
    config.require_credentials()
    ap = argparse.ArgumentParser()
    ap.add_argument("--symbols", help="danh sách mã, phẩy ngăn cách")
    ap.add_argument("--group", help="nhóm chỉ số, vd VN30")
    ap.add_argument("--once", action="store_true", help="chỉ 1 vòng rồi thoát")
    ap.add_argument("--interval", type=int, default=15, help="giây giữa các vòng")
    ap.add_argument("--duration", type=int, help="số giây chạy tối đa rồi tự dừng")
    ap.add_argument("--force", action="store_true", help="bỏ kiểm tra giờ giao dịch")
    args = ap.parse_args()

    symbols = _resolve_symbols(args)
    print(f"[intraday] {len(symbols)} mã | interval {args.interval}s"
          + (" | once" if args.once else "") + (" | force" if args.force else ""))

    from vnstock.api.trading import Trading

    trading = Trading(source="VCI", show_log=False)
    started = time.monotonic()
    rounds = 0
    while True:
        if not args.once and not args.force and not _in_trading_hours():
            print("[intraday] ngoài giờ giao dịch — dừng.")
            break
        n = poll_once(symbols, trading)
        rounds += 1
        print(f"[intraday] vòng {rounds}: upsert {n} mã @ {datetime.now(_VN_TZ).strftime('%H:%M:%S')}")
        if args.once:
            break
        if args.duration and time.monotonic() - started >= args.duration:
            print("[intraday] hết --duration — dừng.")
            break
        time.sleep(args.interval)


if __name__ == "__main__":
    main()
