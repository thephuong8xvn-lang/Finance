# Supabase — Nền tảng tín hiệu chứng khoán VN (Phase 1)

Cơ sở dữ liệu Supabase (Postgres + Auth + RLS + Edge Functions). Build theo từng
**Step** của `Docs/03-PHASE1-BUILD-BRIEF.md`. Python engine ingestion/tính toán
nằm ở `../engine`.

## Migrations (đã áp lên project live)

| File | Step | Nội dung |
|---|---|---|
| `...0001_step_1_1_auth_profiles.sql` | 1.1 | `profiles`, `auth_is_admin()`, `handle_new_user()`, RLS |
| `...0002_step_1_2_market_data.sql`   | 1.2 | `exchanges`(seed)/`sectors`/`symbols`/`price_history`, RLS, search không dấu |
| `...0003_step_1_4_indicators.sql`    | 1.4 | `indicators` (long-format), RLS |
| `...0004_step_1_5_strategies_signals.sql` | 1.5 | `strategies`(seed 2)/`signals`, RLS |
| `...0005_step_1_6_backtest.sql`      | 1.6 | `index_history`/`backtest_results` + FK latest_backtest, RLS |
| `...0006_step_1_7_watchlist_alerts.sql` | 1.7 | `watchlist`/`alert_rules`/`alerts_triggered`, RLS cá nhân |
| `...0007_step_1_8_trade_journal.sql` | 1.8 | `trade_journal` + `recalc_open_trade_pnl()` + auto phí/thuế, RLS |
| `...0008_step_1_9_trade_reports.sql` | 1.9 | `trade_reports`/`signal_performance`/catalogs + `generate_trade_report()` |

`functions/send-alert-emails/` — Edge Function gửi email cảnh báo (Resend).

## Postgres functions (Phase 1)
- `handle_new_user()` · `auth_is_admin()` — auth.
- `set_updated_at()` · `apply_trade_defaults()` (phí mua/bán + **thuế bán 0.1%**).
- `recalc_open_trade_pnl()` — định giá lại lệnh mở (unrealized).
- `vnindex_return(from,to)` — lợi nhuận VN-Index giữa 2 ngày (benchmark).
- `generate_trade_report(trade_id)` — **trọng tâm**: P&L + vs_plan + mistakes/strengths
  + discipline + lessons; trigger khi `status→closed`.
- `update_signal_performance(signal_id)` — chấm điểm tín hiệu theo kết quả thực tế.

## RLS (đã bật MỌI bảng)
- **Thị trường** (`exchanges,sectors,symbols,price_history,indicators,strategies,signals,`
  `index_history,backtest_results,signal_performance,*_catalog`): SELECT cho
  `authenticated`; ghi `auth_is_admin()` / service_role.
- **Cá nhân** (`profiles,watchlist,alert_rules,alerts_triggered,trade_journal,trade_reports`):
  `USING (user_id = auth.uid())` — đã test cô lập user A/B.

## Áp migrations
```powershell
# Local
supabase start; supabase db reset
# Remote
supabase link --project-ref <ref>; supabase db push
```

## Trạng thái Phase 1 — Definition of Done
- ✅ Auth + profiles + RLS (trigger tạo profiles).
- ✅ `price_history` adjusted cho VN30 ~5 năm (38k phiên) + 1.532 mã.
- ✅ Chỉ báo khớp TradingView (Wilder RMA, EMA seed SMA).
- ✅ Tín hiệu sinh ra, truy vết được (snapshot_json).
- ✅ Backtest đủ phí/thuế 0.1%/T+2/lô100/slippage, so VN-Index, walk-forward.
- ✅ Cảnh báo in-app (email qua Edge Function khi cấu hình Resend).
- ✅ Sổ lệnh → đóng lệnh → **tự sinh báo cáo lệnh đúng** (P&L, mistakes/strengths,
  discipline, lessons) — đã verify 1 lệnh lời + 1 lệnh lỗ.
- ✅ RLS kín: user A không thấy dữ liệu user B.

## Dữ liệu test còn trong DB (xóa khi cần)
- 2 user test (`test-phase1@gmail.com`, `test-phase1b@gmail.com`).
- watchlist + alert_rules + 1 alert demo; 2 trade_journal demo + reports.

## ⚠️ Bảo mật
service_role/anon/access-token/Google secret đã lộ trong chat → **rotate** ở Dashboard.
