"""Orchestrator EOD — chạy tay được (cron hóa ở Step sau).

Trình tự mở rộng Phase 2 (theo §16.2 + brief P2 mục 4):
     1. Refresh danh sách mã           -> symbols
     2. Nạp giá EOD                    -> price_history
     3. Nạp VN-Index EOD               -> index_history
     4. Snapshot khối ngoại (P2.2)     -> foreign_trading
     5. Tính chỉ báo (universe)        -> indicators
     6. Refresh stock_snapshot (P2.3)  -> stock_snapshot
     7. Sinh tín hiệu (hệ thống + user)-> signals
     8. Quét cảnh báo                  -> alerts_triggered
     9. Đánh giá tín hiệu + scorecard (P2.7) -> signal_performance, strategy_scorecard
    10. Định giá lại danh mục ảo (P2.5)-> paper_equity_history
    11. Định giá lại lệnh mở thật      -> trade_journal (unrealized P&L)

(Email cảnh báo: Edge Function send-alert-emails gọi riêng/cron sau bước 8.)
(Báo cáo định kỳ P2.8: pg_cron tuần/tháng, KHÔNG nằm trong EOD.)
(Theo quý: ingest_fundamentals + ingest_corporate_actions chạy riêng.)

Dùng:
    python run_eod.py                      # universe mặc định VN30
    python run_eod.py --group VN30 --eod-days 5
    python run_eod.py --skip-symbols
    python run_eod.py --skip-foreign       # bỏ snapshot khối ngoại (chậm/rate-limit)
"""
from __future__ import annotations

import argparse
import sys

import config


def _run(module, argv: list[str]) -> None:
    sys.argv = [module.__name__] + argv
    module.main()


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--group", default="VN30", help="Nhóm cho phân tích nặng (indicators/signals/foreign)")
    ap.add_argument("--eod-days", type=int, default=7)
    ap.add_argument("--skip-symbols", action="store_true")
    ap.add_argument("--skip-foreign", action="store_true")
    # Bảng giá hiển thị TOÀN BỘ mã -> mặc định nạp giá cho cả universe (rỗng = tất cả mã active).
    # Nguồn guest cap ~20 req/phút nên throttle ~3.2s (toàn universe ~80 phút). Đặt --price-group VN30 để chạy nhanh.
    ap.add_argument("--price-group", default="", help="Nhóm nạp GIÁ cho bảng giá (rỗng = toàn bộ mã active)")
    ap.add_argument("--price-throttle", type=float, default=3.2, help="Giây nghỉ giữa mỗi mã khi nạp giá")
    args = ap.parse_args()

    config.require_credentials()

    import db
    import ingest_symbols, ingest_prices, ingest_index, ingest_foreign
    import compute_indicators, generate_signals, scan_alerts, evaluate_signals, detect_regime
    import compute_portfolio_risk, ml_predict, generate_ml_signals

    if not args.skip_symbols:
        print("=== [1/11] Refresh symbols ===")
        _run(ingest_symbols, [])

    print("=== [2/11] EOD prices (toàn bộ mã cho bảng giá) ===")
    price_argv = ["--eod", "--eod-days", str(args.eod_days), "--throttle", str(args.price_throttle)]
    if args.price_group:
        price_argv += ["--group", args.price_group]  # rỗng = nạp toàn bộ mã active
    _run(ingest_prices, price_argv)

    print("=== [3/11] VN-Index EOD ===")
    _run(ingest_index, ["--codes", "VNINDEX", "--years", "1"])

    if not args.skip_foreign:
        print("=== [4/11] Snapshot khối ngoại ===")
        _run(ingest_foreign, ["--group", args.group])
    else:
        print("=== [4/11] Snapshot khối ngoại — BỎ QUA (--skip-foreign) ===")

    print("=== [5/11] Indicators ===")
    _run(compute_indicators, ["--group", args.group])

    print("=== [6/11] Refresh stock_snapshot ===")
    db.rpc("refresh_stock_snapshot")
    print("  stock_snapshot đã refresh")

    print("=== [6b] Nhận diện chế độ thị trường (regime) ===")
    _run(detect_regime, ["--days", "300"])

    print("=== [6c] Dự báo ML (model validated) + backfill realized ===")
    _run(ml_predict, [])

    print("=== [6d] Tín hiệu ML (model validated -> signals) ===")
    _run(generate_ml_signals, [])

    print("=== [7/11] Signals (hệ thống + chiến lược user, gate theo regime) ===")
    _run(generate_signals, ["--group", args.group])

    print("=== [8/11] Scan alerts ===")
    _run(scan_alerts, [])

    print("=== [9/11] Đánh giá tín hiệu + strategy_scorecard ===")
    _run(evaluate_signals, [])

    print("=== [10/11] Định giá lại danh mục ảo ===")
    db.rpc("recalc_paper_portfolios")
    print("  danh mục ảo đã định giá lại + lưu equity")

    print("=== [11/11] Định giá lại lệnh mở thật (unrealized P&L) ===")
    print("  lệnh mở đã định giá lại:", db.rpc("recalc_open_trade_pnl"))

    print("=== [11b] Phân tích rủi ro danh mục (VaR/tương quan/tập trung) ===")
    _run(compute_portfolio_risk, ["--window", "120"])

    print("=== EOD hoàn tất ===")


if __name__ == "__main__":
    main()
