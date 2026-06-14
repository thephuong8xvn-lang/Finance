"""Step P2.6 — Xử lý hàng chờ backtest chiến lược người dùng.

UI đặt strategies.status = 'backtesting' khi user bấm "Chạy backtest".
Script này (chạy trong run EOD hoặc chạy tay):
  1. Tìm chiến lược user status='backtesting'.
  2. Chạy backtest walk-forward (4 fold, VN30, 5 năm) qua run_backtest.
  3. Áp tiêu chí "validated" (§9.4): alpha > 0 sau phí, ≥ 30 lệnh,
     không cờ overfit → status='validated'; ngược lại trả về 'draft'.

Dùng:
    python process_backtest_queue.py
"""
from __future__ import annotations

import sys

import config
import db


def _run_backtest(code: str) -> bool:
    import run_backtest

    sys.argv = ["run_backtest", "--strategy", code, "--group", "VN30",
                "--years", "5", "--walk-forward", "4"]
    try:
        run_backtest.main()
        return True
    except SystemExit as e:
        print(f"  [queue] {code}: backtest dừng — {e}")
        return False
    except Exception as e:  # noqa: BLE001
        print(f"  [queue] {code}: LỖI backtest — {repr(e)[:200]}")
        return False


def main() -> None:
    config.require_credentials()
    queue = db.fetch_all(
        "strategies",
        "select=id,code,name&owner_type=eq.user&status=eq.backtesting&order=updated_at",
    )
    if not queue:
        print("[queue] không có chiến lược chờ backtest.")
        return
    print(f"[queue] {len(queue)} chiến lược chờ backtest")

    for st in queue:
        print(f"[queue] chạy {st['code']} ({st['name']})...")
        if not _run_backtest(st["code"]):
            db.patch("strategies", f"id=eq.{st['id']}", {"status": "draft"})
            continue
        rows = db.fetch("strategies", f"select=latest_backtest_id&id=eq.{st['id']}")
        bt_id = rows[0].get("latest_backtest_id") if rows else None
        if not bt_id:
            db.patch("strategies", f"id=eq.{st['id']}", {"status": "draft"})
            continue
        bt = db.fetch(
            "backtest_results",
            f"select=alpha_vs_benchmark,total_trades,is_overfit_warning,validation_method&id=eq.{bt_id}",
        )[0]

        alpha = float(bt["alpha_vs_benchmark"]) if bt["alpha_vs_benchmark"] is not None else None
        ok = (
            bt["validation_method"] == "walk_forward"
            and alpha is not None and alpha > 0
            and int(bt["total_trades"]) >= 30
            and not bt["is_overfit_warning"]
        )
        new_status = "validated" if ok else "draft"
        db.patch("strategies", f"id=eq.{st['id']}", {"status": new_status})
        why = ("ĐẠT" if ok else
               f"KHÔNG ĐẠT (alpha={alpha}, trades={bt['total_trades']}, overfit={bt['is_overfit_warning']})")
        print(f"  [queue] {st['code']} -> {new_status} — {why}")


if __name__ == "__main__":
    main()
