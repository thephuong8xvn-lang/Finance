"""Step P2.2 — Snapshot EOD giao dịch khối ngoại -> bảng `foreign_trading`.

Nguồn: vnstock Trading.price_board (VCI) — chỉ có số liệu phiên hiện tại,
không backfill được lịch sử → chạy sau mỗi phiên để tích lũy.
Đồng thời cập nhật `symbols.outstanding_shares` từ listed_share.

Dùng:
    python ingest_foreign.py            # mọi mã active
    python ingest_foreign.py --symbols HPG,VNM
"""
from __future__ import annotations

import argparse
import time
import warnings
from datetime import date

warnings.filterwarnings("ignore")

import config
import db

_BATCH = 100  # số mã mỗi lần gọi price_board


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


def main() -> None:
    config.require_credentials()
    ap = argparse.ArgumentParser()
    ap.add_argument("--symbols", help="danh sách mã, phẩy ngăn cách")
    ap.add_argument("--group", help="Nhóm chỉ số, vd VN30")
    args = ap.parse_args()

    if args.symbols:
        symbols = [s.strip().upper() for s in args.symbols.split(",") if s.strip()]
    elif args.group:
        from data_sources import get_data_source

        symbols = get_data_source().group_symbols(args.group) or []
        if not symbols:
            print(f"[foreign] nhóm {args.group} rỗng từ nguồn, fallback sang DB active")
    else:
        symbols = []
    if not symbols:
        symbols = sorted(
            s["symbol"]
            for s in db.fetch_all("symbols", "select=symbol&is_active=eq.true")
        )
    print(f"[foreign] {len(symbols)} mã")

    from vnstock.api.trading import Trading

    t = Trading(source="VCI", show_log=False)
    today = date.today().isoformat()

    ft_rows: list[dict] = []
    share_updates: dict[int, list[str]] = {}
    for i in range(0, len(symbols), _BATCH):
        chunk = symbols[i : i + _BATCH]
        pb = None
        for attempt in (1, 2, 3):
            try:
                pb = t.price_board(symbols_list=chunk)
                break
            except KeyboardInterrupt:
                raise
            except BaseException as e:  # noqa: BLE001 — vnstock raise SystemExit khi rate-limit
                if attempt == 3:
                    print(f"[foreign] batch {i // _BATCH + 1} LỖI: {repr(e)[:150]}")
                else:
                    time.sleep(65)
        if pb is None:
            continue
        for _, r in pb.iterrows():
            sym = str(_col(r, "listing", "symbol") or "").strip().upper()
            if not sym:
                continue
            buy_vol = _num(_col(r, "match", "foreign_buy_volume"))
            sell_vol = _num(_col(r, "match", "foreign_sell_volume"))
            buy_val = _num(_col(r, "match", "foreign_buy_value"))
            sell_val = _num(_col(r, "match", "foreign_sell_value"))
            cur_room = _num(_col(r, "match", "current_room"))
            tot_room = _num(_col(r, "match", "total_room"))
            room_pct = (
                round(cur_room / tot_room * 100, 2)
                if cur_room is not None and tot_room
                else None
            )
            if any(v is not None for v in (buy_vol, sell_vol, buy_val, sell_val)):
                ft_rows.append(
                    {
                        "symbol": sym,
                        "date": today,
                        "buy_volume": int(buy_vol) if buy_vol is not None else None,
                        "sell_volume": int(sell_vol) if sell_vol is not None else None,
                        "buy_value": buy_val,
                        "sell_value": sell_val,
                        "net_value": (buy_val or 0) - (sell_val or 0)
                        if buy_val is not None or sell_val is not None
                        else None,
                        "current_room_pct": room_pct,
                    }
                )
            listed = _num(_col(r, "listing", "listed_share"))
            if listed and listed > 0:
                share_updates.setdefault(int(listed), []).append(sym)
        print(f"[foreign] batch {i // _BATCH + 1}/{-(-len(symbols) // _BATCH)}: {len(ft_rows)} row")

    n = db.upsert("foreign_trading", ft_rows, on_conflict="symbol,date")
    print(f"[foreign] upsert {n} row foreign_trading (phiên {today})")

    # cập nhật outstanding_shares (PATCH theo nhóm cùng giá trị)
    n_sh = 0
    for listed, syms in share_updates.items():
        for j in range(0, len(syms), 200):
            chunk = syms[j : j + 200]
            db.patch("symbols", f"symbol=in.({','.join(chunk)})", {"outstanding_shares": listed})
            n_sh += len(chunk)
    print(f"[foreign] cập nhật outstanding_shares cho {n_sh} mã")


if __name__ == "__main__":
    main()
