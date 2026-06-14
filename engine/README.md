# Python Data Engine — Phase 1 (Step 1.3: Ingestion vnstock)

Nạp **danh sách mã** và **lịch sử giá (đã điều chỉnh)** từ `vnstock` vào Supabase
(`symbols`, `price_history`). Ghi bằng **service_role key** (bypass RLS), upsert
idempotent theo PK.

## Yêu cầu
- **Python 3.12** (vnstock chưa có wheel cho 3.14). venv đã tạo ở `engine/.venv`.
- File `.env` (xem `.env.example`) chứa `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY`.

## Cấu trúc
```
engine/
├─ config.py                  # đọc .env, map sàn HSX->HOSE
├─ db.py                      # upsert PostgREST (service_role, merge-duplicates)
├─ data_sources/
│  ├─ base.py                 # DataSource ABC + DTO (SymbolInfo, PriceBar)
│  └─ vnstock_source.py       # nguồn VCI/TCBS qua vnstock
├─ ingest_symbols.py          # nạp mã -> symbols
├─ ingest_prices.py           # nạp giá -> price_history (backfill / EOD)
├─ indicators.py              # [1.4] công thức chỉ báo (Wilder RMA, EMA seed SMA)
├─ compute_indicators.py      # [1.4] tính chỉ báo -> indicators (long-format)
├─ strategy_rules.py          # [1.5] luật dò sự kiện + stop/target + confidence
├─ generate_signals.py        # [1.5] chạy chiến lược -> signals (upsert idempotent)
├─ ingest_index.py            # [1.6] nạp VN-Index -> index_history (benchmark)
├─ backtest.py                # [1.6] engine mô phỏng (phí/thuế/slippage/T+2/lô100)
├─ run_backtest.py            # [1.6] chạy backtest -> backtest_results (+ walk-forward)
├─ scan_alerts.py             # [1.7] quét alert_rules -> alerts_triggered
└─ run_eod.py                 # orchestrator EOD 7 bước (giá→index→chỉ báo→tín hiệu→cảnh báo→định giá lệnh mở)
```

## Chạy (PowerShell)
```powershell
$py = ".\engine\.venv\Scripts\python.exe"

# 1) Nạp danh sách mã
& $py engine\ingest_symbols.py

# 2) Backfill 5 năm cho VN30 (verify Phase 1)
& $py engine\ingest_prices.py --group VN30 --years 5

# 3) Tính chỉ báo cho VN30 (Step 1.4)
& $py engine\compute_indicators.py --group VN30

# 4) Sinh tín hiệu cho VN30 (Step 1.5)
& $py engine\generate_signals.py --group VN30

# 5) Backtest (Step 1.6) — cần VN-Index trước
& $py engine\ingest_index.py --codes VNINDEX --years 6
& $py engine\run_backtest.py --strategy MA_CROSS_50_200 --group VN30 --years 5
& $py engine\run_backtest.py --strategy RSI_OVERSOLD_BOUNCE --group VN30 --years 5 --walk-forward 4

# 6) Quét cảnh báo (Step 1.7)
& $py engine\scan_alerts.py

# 7) Cập nhật EOD hằng ngày — chạy đủ chuỗi 6 bước
& $py engine\run_eod.py --group VN30
```

## Cảnh báo (Step 1.7)
- `scan_alerts.py` quét `alert_rules` active theo phiên mới nhất, hỗ trợ điều kiện
  `price` / `indicator` / `cross` / `volume_spike` và scope `symbol`/`watchlist`/`strategy`.
- Idempotent theo `(rule, symbol, phiên)` + tôn trọng `cooldown_hours`.
- **Email**: Edge Function `Supabase/functions/send-alert-emails` đọc hàng chờ
  (`email_sent_at IS NULL`, rule có kênh `email`), gửi qua Resend, đánh dấu đã gửi.
  Deploy: `supabase functions deploy send-alert-emails` + `supabase secrets set RESEND_API_KEY=...`.
  (Chưa có RESEND_API_KEY → hàm chạy chế độ dry-run, vẫn đánh dấu để test luồng.)

## Sổ lệnh (Step 1.8)
- `trade_journal` — lệnh thật của người dùng, **RLS chỉ chủ sở hữu**.
- Trigger `apply_trade_defaults()` (Postgres) tự tính **phí mua/bán + thuế bán 0.1%**
  khi để trống → giữ mọi tính toán tiền ở Postgres, không để frontend tự tính.
- `recalc_open_trade_pnl()` định giá lại lệnh OPEN (unrealized P&L) theo giá đóng cửa
  mới nhất — gọi trong `run_eod.py` (bước 7) hoặc RPC `db.rpc("recalc_open_trade_pnl")`.
- (Tính P&L khi đóng + sinh báo cáo lệnh: Step 1.9.)

## Backtest (Step 1.6) — tính ĐỦ chi phí VN
- Phí mua/bán + **thuế bán 0.1%** + slippage; **T+2** (mua phiên i, bán từ i+2);
  **lô 100**; vốn hữu hạn + định cỡ theo `max_position_pct`; **không look-ahead**
  (tín hiệu phiên T → vào/thoát giá mở cửa T+1).
- So **VN-Index** cùng kỳ → `alpha_vs_benchmark`; cờ `is_overfit_warning`.
- `--walk-forward k` chia kỳ thành k fold OOS, vốn cuốn chiếu. (2 chiến lược Phase 1
  không có tham số tối ưu nên WF ≈ phân đoạn out-of-sample.)
- Lưu `equity_curve_json` (chiến lược + benchmark), `trades_json`, `fees_config_json` (audit).

## Tín hiệu (Step 1.5)
- 2 chiến lược hệ thống: `MA_CROSS_50_200` (golden/death cross) và
  `RSI_OVERSOLD_BOUNCE` (RSI cắt 30 lên / 70 xuống).
- Mỗi tín hiệu lưu `snapshot_json` (giá trị chỉ báo lúc sinh) → **truy vết được**.
- `suggested_stop_loss`/`target` từ `risk` trong `config_json`; `confidence` hạ
  xuống medium/low khi đang trần-sàn (CE/FL) hoặc thanh khoản thấp (LOW_LIQ).
- Upsert idempotent theo `(strategy_id, symbol, trigger_date, signal_type)`.

## Chỉ báo (Step 1.4) — khớp TradingView
- Tính từ `adj_close`. RSI14/ATR14 dùng **Wilder RMA**; EMA seed bằng **SMA(n)**;
  Bollinger dùng **stdev quần thể (ddof=0)** — đều khớp công thức Pine của TradingView.
- Cờ đặc thù VN: `CE`/`FL` (chạm sát biên độ trần/sàn theo sàn 7/10/15),
  `LOW_LIQ` (GTGD 20 phiên TB < 1 tỷ đồng). Cờ chỉ ghi khi = 1.

## Lớp trừu tượng nguồn (`data_source`)
Đổi nguồn bằng `DATA_SOURCE=VCI|TCBS` trong `.env`, hoặc thêm class mới kế thừa
`DataSource` trong `data_sources/` rồi đăng ký ở `get_data_source()`. Code ingest
không phụ thuộc nguồn cụ thể.

## Quy ước đặc thù VN đã áp
- Giá vnstock theo **nghìn đồng** → nhân 1000, lưu **đồng** (§17).
- Lịch sử VCI/TCBS **đã điều chỉnh** cổ tức/chia tách → dùng cho `adj_close`
  (Phase 1 lưu cùng giá cho open/high/low/close; tách giá thô khi có
  `corporate_actions` ở Phase 2).
- Upsert theo PK (`symbols.symbol`, `price_history.(symbol,date)`) → idempotent,
  chạy lại không nhân đôi.
- Mã cổ phiếu = 3 ký tự; map sàn `HSX → HOSE`.

## Verify (Step 1.3)
- `symbols` có vài trăm mã.
- `price_history` có dữ liệu nhiều năm cho VN30.
Script in ra số đếm cuối mỗi lần chạy.
