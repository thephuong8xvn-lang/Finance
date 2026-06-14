# PHASE 1 — BUILD BRIEF CHO ANTIGRAVITY (Database trước)

> **Cách dùng:** đưa file này + `01-FUNCTIONAL-SPEC.md` vào Antigravity làm context, rồi dùng phần "PROMPT KHỞI ĐỘNG" ở cuối để ra lệnh. File này mô tả CHÍNH XÁC lát cắt Phase 1 cần dựng, theo thứ tự, kèm tiêu chí hoàn thành. KHÔNG dựng Phase 2/3.

---

## 0. MỤC TIÊU LÁT CẮT PHASE 1

Dựng nền tảng dữ liệu + một luồng chạy được end-to-end:
**ingest giá thật → tính chỉ báo → sinh tín hiệu → người dùng ghi lệnh → hệ thống sinh báo cáo lệnh.**

Nguyên tắc: **một lát cắt dọc chạy được** quan trọng hơn nhiều bảng rỗng. Làm đúng thứ tự bên dưới, mỗi bước phải verify được trước khi sang bước sau.

Stack: Supabase (Postgres + Auth + RLS + Edge Functions + pg_cron). Python engine cho ingestion (vnstock). Mọi tính toán P&L/báo cáo lệnh đặt ở **Postgres function/trigger** (không để frontend tự tính).

---

## 1. THỨ TỰ DỰNG (theo step, verify từng bước)

### Step 1.1 — Auth & profiles
- Bật Supabase Auth (email + Google).
- Bảng `profiles` (xem 01-SPEC §4.4): `id, email, full_name, avatar_url, role, default_capital, risk_per_trade_pct, broker_fee_pct, accepted_disclaimer_at`.
- Trigger tạo `profiles` tự động khi có user mới trong `auth.users`.
- Helper `auth_is_admin()` đọc `profiles.role`.
- **Verify:** đăng ký 1 user test → có row trong `profiles`, role mặc định `user`.

### Step 1.2 — Dữ liệu thị trường (lookup + giá)
Bảng theo §5: `exchanges`, `sectors`, `symbols`, `price_history`.
- `price_history` PK `(symbol, date)`, có `adj_close`. Index `(symbol,date)` và `(date)`.
- Seed `exchanges` (HOSE/HNX/UPCOM với biên độ 7/10/15, lot 100).
- **Verify:** insert thủ công 1 mã + vài phiên giá → query ra đúng.

### Step 1.3 — Pipeline ingestion vnstock (Python)
- Script Python dùng `vnstock`: nạp danh sách mã → `symbols`; nạp lịch sử OHLCV (adjusted) → `price_history`.
- Có lớp trừu tượng `data_source` để đổi nguồn (VCI/TCBS) nếu cần.
- Upsert idempotent theo PK. Ghi bằng `service_role key`.
- Job cập nhật EOD (chạy tay được ở Phase 1; cron hóa sau).
- **Verify:** chạy script → `symbols` có vài trăm mã, `price_history` có dữ liệu nhiều năm cho ít nhất nhóm VN30.

### Step 1.4 — Chỉ báo
- Bảng `indicators` (§6.2), PK `(symbol, date, indicator_code)`.
- Python tính: MA20/50/200, EMA12/26, RSI14, MACD(+signal,+hist), Bollinger(20,2), VOL_MA20, ATR14 — dùng `adj_close`.
- Đánh dấu phiên trần/sàn (CE/FL) và cờ `low_liquidity`.
- **Verify:** RSI/MA của 1 mã khớp khi đối chiếu TradingView (sai số nhỏ).

### Step 1.5 — Chiến lược & tín hiệu
- Bảng `strategies` (§8.2) + `signals` (§8.3).
- Seed 2 chiến lược hệ thống: `MA_CROSS_50_200` và `RSI_OVERSOLD_BOUNCE` (config_json theo mẫu trong spec).
- Python chạy chiến lược trên dữ liệu → ghi `signals` (kèm `snapshot_json`, `suggested_stop_loss`, `suggested_target`, `confidence`, `rationale`).
- **Verify:** có ít nhất vài tín hiệu sinh ra, mỗi tín hiệu truy vết được chiến lược + giá trị chỉ báo.

### Step 1.6 — Backtest engine
- Bảng `backtest_results` (§9.3).
- Engine (Python) tính ĐỦ: phí mua/bán + thuế bán 0.1% + slippage + T+2 + lô 100, không look-ahead. Hỗ trợ walk-forward.
- So benchmark VN-Index → `alpha_vs_benchmark`. Cờ `is_overfit_warning`.
- **Verify:** chạy backtest 1 chiến lược ra equity_curve + KPI (return/Sharpe/maxDD/win/PF) + so VN-Index.

### Step 1.7 — Watchlist & cảnh báo
- `watchlist` (user_id, symbol). `alert_rules` (§10.2) + `alerts_triggered` (§10.3).
- Job quét rule sau phiên → tạo `alerts_triggered`.
- Edge Function gửi email cảnh báo (Resend/SMTP).
- **Verify:** tạo rule "RSI < 30 cho HPG" → khi thỏa, có row triggered + email.

### Step 1.8 — Sổ lệnh ⭐
- `trade_journal` (§11.2) — đầy đủ field vào/thoát/kế hoạch/conviction.
- RLS: chỉ chủ sở hữu (`user_id = auth.uid()`).
- **Verify:** user tạo lệnh mua → lưu; lệnh `open` định giá lại unrealized P&L theo giá mới nhất.

### Step 1.9 — Báo cáo lệnh ⭐⭐ (tính năng đặc trưng)
- Lookup: `mistake_catalog`, `strength_catalog` (seed theo §12.4).
- Bảng `trade_reports` (§12.2) 1-1 với trade_journal.
- **Postgres function `generate_trade_report(trade_id)`** chạy khi `trade_journal.status → closed` (trigger):
  1. Tính `net_pnl`, `net_pnl_pct` (trừ phí mua+bán+thuế 0.1%).
  2. `vs_benchmark_pct` = lợi nhuận lệnh − lợi nhuận VN-Index cùng kỳ.
  3. `vs_plan_json`: so stop/target/timing/holding thực tế vs kế hoạch (§12.3).
  4. Quét rule → gắn `mistakes[]` + `strengths[]` (§12.4).
  5. Tính `discipline_score` (§12.5).
  6. Sinh `lessons_text` từ template.
  7. Nếu `entry_type=signal_based` → cập nhật `signal_accuracy` + đẩy vào `signal_performance`.
- `signal_performance` (§14.2) để chấm điểm chiến lược theo kết quả thực tế.
- **Verify:** đóng 1 lệnh lời và 1 lệnh lỗ → mỗi lệnh sinh `trade_reports` đúng: số P&L đúng, lệnh lỗ "cắt lỗ trễ" được gắn đúng tag, discipline_score hợp lý.

---

## 2. RLS — QUY TẮC BẮT BUỘC

| Nhóm bảng | Policy |
|---|---|
| `profiles` | chủ sở hữu đọc/sửa của mình; admin đọc hết |
| Thị trường (`exchanges, sectors, symbols, price_history, indicators, strategies(system), signals`) | SELECT cho `authenticated`; INSERT/UPDATE chỉ `auth_is_admin()` hoặc service_role |
| Cá nhân (`watchlist, alert_rules, alerts_triggered, trade_journal, trade_reports`) | `FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid())` |

Bật RLS trên MỌI bảng. Python engine ghi dữ liệu thị trường bằng `service_role key` (bypass RLS, chỉ ở backend).

---

## 3. POSTGRES FUNCTIONS CẦN CÓ (Phase 1)

- `handle_new_user()` — trigger tạo profiles.
- `auth_is_admin()` — kiểm tra role.
- `recalc_open_trade_pnl()` — định giá lại lệnh mở (unrealized) hằng ngày.
- `generate_trade_report(trade_id)` — sinh báo cáo lệnh (logic §12.6). **Đây là function quan trọng nhất.**
- `update_signal_performance(signal_id)` — cập nhật hiệu suất tín hiệu.
- `vnindex_return(from_date, to_date)` — helper tính lợi nhuận VN-Index giữa 2 ngày (cho so benchmark).

---

## 4. KHÔNG LÀM Ở PHASE 1 (tránh phình)

Bỏ qua: `fundamentals`/screener, `intraday_quotes` realtime, `paper_portfolios` (mô phỏng), trình tạo chiến lược không-code, ML, leaderboard, báo cáo định kỳ PDF, Zalo/push, broker API. Tất cả là Phase 2/3.

---

## 5. TIÊU CHÍ HOÀN THÀNH PHASE 1 (Definition of Done)

✅ Đăng nhập được (email + Google), có profiles + disclaimer.
✅ `price_history` có dữ liệu thật (adjusted) cho nhóm VN30 nhiều năm.
✅ Chỉ báo tính đúng, đối chiếu khớp TradingView.
✅ Có tín hiệu sinh ra, truy vết được.
✅ Backtest chạy ra KPI + so VN-Index, có tính phí/thuế/T+.
✅ Tạo cảnh báo → nhận được (in-app + email).
✅ Ghi lệnh thật → đóng lệnh → **tự sinh báo cáo lệnh đúng** (P&L, điểm sai/điểm tốt, discipline, bài học).
✅ RLS kín: user A không thấy sổ lệnh user B.

---

## 6. PROMPT KHỞI ĐỘNG (dán vào Antigravity)

> Context: đọc `01-FUNCTIONAL-SPEC.md` và `03-PHASE1-BUILD-BRIEF.md`.
>
> Nhiệm vụ: dựng **Phase 1** của nền tảng tín hiệu chứng khoán VN trên Supabase, theo đúng thứ tự step ở mục 1 của build brief. Bắt đầu từ **Step 1.1 (Auth & profiles)** và **Step 1.2 (bảng thị trường)**: sinh migration SQL tạo bảng + RLS + trigger + index, kèm seed `exchanges`. Bật RLS mọi bảng theo mục 2. Dừng lại sau Step 1.2 để tôi review và verify trước khi sang Step 1.3.
>
> Ràng buộc: tuân thủ đặc thù VN (T+2, phí + thuế bán 0.1%, biên độ trần/sàn, lô 100); mọi tính toán P&L/báo cáo đặt ở Postgres function; dùng `adj_close` cho tính toán; KHÔNG dựng Phase 2/3.

> **Mẹo điều khiển Antigravity:** ra lệnh từng Step (1.1 → 1.9), verify xong mới sang bước kế. Đừng yêu cầu "làm hết Phase 1 một lần" — dễ sinh lỗi khó lần. Function `generate_trade_report` (Step 1.9) nên làm kỹ và test riêng với 1 lệnh lời + 1 lệnh lỗ.
