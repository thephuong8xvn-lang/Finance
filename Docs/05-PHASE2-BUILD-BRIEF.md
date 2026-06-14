# PHASE 2 — BUILD BRIEF CHO ANTIGRAVITY (Phân tích cơ bản + mô phỏng + cải tiến)

> **Phiên bản:** 1.0 · **Ngày:** 11/06/2026
> **Tiền đề:** Phase 1 HOÀN TẤT và đã verify trên project live ngày 11/06/2026 (DB Step 1.1–1.9 + UI Step 2.0–2.10). Dữ liệu thật: 1.532 mã, ~38k phiên giá, ~520k chỉ báo, 2 chiến lược hệ thống, backtest walk-forward, sổ lệnh + báo cáo lệnh chạy đúng, RLS kín.
> **Cách dùng:** đưa file này + `01-FUNCTIONAL-SPEC.md` + `02-LAYOUT-SPEC.md` vào context. Ra lệnh **từng Step (P2.1 → P2.9)**, verify xong mới sang bước kế. KHÔNG dựng Phase 3.

---

## 0. MỤC TIÊU LÁT CẮT PHASE 2

Mở rộng nền tảng Phase 1 thành vòng lặp cải tiến hoàn chỉnh:
**dữ liệu cơ bản → screener → cảnh báo đa điều kiện → paper trading → chiến lược người dùng tự tạo → chấm điểm chiến lược theo kết quả THỰC TẾ → báo cáo hành vi định kỳ → sổ tay giao dịch.**

Nguyên tắc giữ nguyên từ Phase 1: **một lát cắt dọc chạy được** (DB + engine + UI cho từng tính năng) quan trọng hơn nhiều bảng rỗng. Mỗi step gồm migration + engine job (nếu có) + màn UI + tiêu chí verify.

---

## 1. NGỮ CẢNH KỸ THUẬT KẾ THỪA TỪ PHASE 1 (BẮT BUỘC TUÂN THỦ)

Những quy ước đã chốt và đã chạy trên production — KHÔNG đổi:

- **DB:** Supabase remote ref `qkhuzroigdnakihpnmve`. Migration đặt tại `Supabase/migrations/`, đặt tên `2026MMDDxxxxxx_step_p2_<n>_<slug>.sql`. Áp SQL qua Management API `POST /v1/projects/<ref>/database/query` (lưu ý: phải set header `User-Agent: curl/8.4.0`, UA mặc định của urllib bị Cloudflare chặn 403).
- **Giá lưu theo ĐỒNG** (vnstock trả nghìn đồng → ×1000 khi ingest). `adj_close` cho MỌI tính toán. VN-Index ở `index_history` (KHÔNG ×1000).
- **Engine Python 3.12** tại `engine/` (venv `engine/.venv` — máy có sẵn 3.14 nhưng vnstock/numpy không có wheel, đừng dùng). Set `PYTHONUTF8=1` khi chạy. Ghi DB bằng `service_role key` qua PostgREST (`engine/db.py` — upsert idempotent theo PK). vnstock dùng API mới `vnstock.api` (Listing/Quote); lớp trừu tượng nguồn ở `engine/data_sources/`.
- **Frontend:** React + Vite + TS + Tailwind + shadcn tại `src/`. Chỉ dùng anon key + RLS. Mọi tính toán P&L ở Postgres — frontend chỉ đọc. Component nền sẵn có: `PriceTag`, `DataTable`, `KpiCard`, `SignalCard`, `Badge`, `TradingViewWidget` (`src/components/`), helpers `formatVND/formatPct/formatPrice` (`src/lib/formatters.ts`).
- **Đặc thù VN:** T+2, phí theo `profiles.broker_fee_pct` + thuế bán 0.1%, lô 100, biên độ trần/sàn theo sàn, màu giá VN (xanh tăng/đỏ giảm/vàng TC/tím trần/cyan sàn) chỉ cho số giá, dark mode mặc định.
- **Run EOD hiện tại** (`engine/run_eod.py`): prices → index → indicators → signals → alerts. Phase 2 sẽ chèn thêm bước (xem mục 4).

⚠️ **Việc cần làm trước khi build (ops, không phải code):** rotate service_role key, Supabase access token, Google OAuth secret (đã bị dán trong chat khi setup Phase 1).

---

## 2. THỨ TỰ DỰNG (theo step, verify từng bước)

### Step P2.1 — Phân ngành (sectors) — nợ từ Phase 1
Bảng `sectors` đã tồn tại nhưng RỖNG, `symbols.sector_id` toàn null. Screener cần ngành.
- Engine: `ingest_sectors.py` — lấy phân ngành (ICB) từ vnstock Listing → seed `sectors` (code/name_vi, sub-ngành dùng `parent_id`) → cập nhật `symbols.sector_id`.
- UI: thêm filter "Ngành" vào `/market` (pill/dropdown cạnh filter sàn).
- **Verify:** ≥ 80% mã active có `sector_id`; `/market` lọc được theo ngành.

### Step P2.2 — Dữ liệu cơ bản + khối ngoại + corporate actions
- Bảng `fundamentals` (§7.1): PK `(symbol, period)`, đủ field revenue/net_profit/eps/pe/pb/ps/roe/roa/debt_to_equity/margins/growth_yoy/market_cap, `period_type` quarter/annual.
- Bảng `corporate_actions` (§5.8) + `foreign_trading` (§5.9) PK `(symbol, date)`.
- Engine: `ingest_fundamentals.py` (chạy theo quý + chạy tay được; ưu tiên VN30 + HOSE trước, toàn thị trường sau), `ingest_foreign.py` (EOD), `ingest_corporate_actions.py`. Upsert idempotent. Kiểm tra chất lượng: giá trị âm/null bất thường → log warning.
- RLS: cả 3 bảng theo nhóm "thị trường" (SELECT cho authenticated; ghi chỉ service_role/admin).
- UI `/stocks/:symbol`: bật tab **Cơ bản** (P/E, P/B, ROE, tăng trưởng — bảng theo quý + mini chart) và tab **Khối ngoại** (mua/bán ròng, room) theo §10.2 layout-spec.
- **Verify:** P/E, ROE của 3 mã lớn (VNM, HPG, FPT) khớp nguồn công khai (sai số chấp nhận được do thời điểm); 2 tab hiển thị dữ liệu thật; `fundamentals` có ≥ 4 quý gần nhất cho nhóm VN30.

### Step P2.3 — Screener (bộ lọc cổ phiếu)
- View/materialized view `stock_snapshot`: gộp mỗi mã 1 row — giá mới nhất, %thay đổi, GTGD TB 20 phiên, chỉ báo mới nhất (RSI14, MA20/50/200, VOL_MA20...), fundamentals mới nhất (pe, pb, roe, market_cap, growth...), sector, exchange. Refresh sau run EOD.
- Bảng `saved_screens` (§7.3) — RLS cá nhân.
- Postgres function `run_screener(criteria_json)` đọc `stock_snapshot`, trả danh sách mã khớp. Schema criteria: mảng điều kiện `{field, op, value}` AND với nhau (op: `>`, `<`, `>=`, `<=`, `=`, `between`, `cross_above`/`cross_below` cho cặp MA).
- UI `/screener` (§15 layout-spec): panel điều kiện trái (nhóm Cơ bản / Kỹ thuật) → bảng kết quả phải (DataTable, PriceTag) → lưu/nạp bộ lọc → nút **"Tạo cảnh báo từ bộ lọc này"** (sang Step P2.4). Thêm mục Screener vào sidebar.
- **Verify:** lọc "P/E < 15 AND ROE > 15% AND RSI14 < 50" ra danh sách hợp lý, đối chiếu tay 2–3 mã; lưu bộ lọc → nạp lại đúng.

### Step P2.4 — Cảnh báo nâng cao (đa điều kiện)
- Mở rộng `condition_json` của `alert_rules`: hỗ trợ `{ "type": "all_of" | "any_of", "conditions": [...] }` lồng nhau + loại điều kiện mới `{ "type": "fundamental", "field": "pe", "op": "<", "value": 15 }` (đọc `stock_snapshot`).
- Engine: `scan_alerts.py` xử lý đệ quy all_of/any_of; giữ cooldown + message rõ ràng (liệt kê từng điều kiện đã thỏa).
- Thêm risk settings vào `profiles` (§13.4): `max_position_pct` (default 10), `max_portfolio_drawdown_pct` (default 15), `max_open_positions` (default 10) — dùng ở P2.5 và cảnh báo sổ lệnh.
- UI `/alerts`: form tạo rule hỗ trợ thêm/bớt điều kiện con (builder AND/OR), điều kiện cơ bản chọn từ field fundamentals.
- **Verify:** tạo rule "RSI14 < 35 AND P/E < 20" cho 1 mã đang thỏa → quét sinh `alerts_triggered` + email; rule chưa thỏa không bắn.

### Step P2.5 — Paper trading (danh mục mô phỏng) ⭐
Tách biệt hoàn toàn sổ lệnh thật (§11.4).
- Bảng `paper_portfolios` (id, user_id, name, initial_capital, cash_balance, created_at), `paper_trades` (mirror `trade_journal` + portfolio_id, không cần conviction/rationale bắt buộc), `paper_positions` (portfolio_id, symbol, quantity, avg_cost, t_plus_lock_until). RLS cá nhân cả 3 bảng.
- **Postgres functions** (logic ở DB, không để frontend tính):
  - `paper_buy(portfolio_id, symbol, qty, price)` — kiểm tra: đủ tiền, lô 100, qty > 0; trừ cash (giá + phí theo `broker_fee_pct`); set khóa T+2 (`t_plus_lock_until = entry_date + 2 phiên giao dịch`); chặn nếu vượt `max_position_pct`/`max_open_positions` (trả lỗi rõ).
  - `paper_sell(portfolio_id, symbol, qty, price)` — chặn nếu chưa qua T+2; cộng cash (giá − phí − thuế bán 0.1%); đóng `paper_trades` tương ứng (FIFO) và tính net_pnl cùng công thức §11.3.
  - `recalc_paper_portfolios()` — định giá lại vị thế mở theo `adj_close` mới nhất, lưu equity hằng ngày vào `paper_equity_history` (portfolio_id, date, equity) để vẽ curve.
- Engine: thêm `recalc_paper_portfolios()` vào cuối run EOD.
- UI `/paper`: tạo danh mục ảo (vốn ban đầu) → đặt lệnh mua/bán ảo (form kiểm tra lỗi từ function trả về) → bảng vị thế (giá vốn/giá hiện/unrealized) + lịch sử lệnh + **equity curve so VN-Index** (tái dùng `EquityCurveChart`). Sidebar thêm "Mô phỏng" (icon `Briefcase`).
- **Verify:** mua ảo 200 HPG → bán ngay bị chặn T+2 → sau 2 phiên bán được → cash + P&L đúng công thức (đối chiếu tay); user B không thấy danh mục của A.

### Step P2.6 — Thư viện chiến lược + trình tạo không-code ⭐
- `strategies` đã có `owner_user_id`, `is_public`, `status`, `config_json` — KHÔNG đổi schema; bổ sung RLS: user CRUD chiến lược của mình (`owner_user_id = auth.uid()`); đọc được chiến lược hệ thống + chiến lược user khác có `is_public = true AND status = 'validated'`.
- UI `/strategies/new` — wizard không-code sinh `config_json` đúng schema §8.2:
  1. Điều kiện vào (entry): chọn loại luật (giao cắt MA/EMA, ngưỡng RSI, MACD cắt signal, giá vượt BB, KL đột biến) + tham số.
  2. Điều kiện thoát (exit): tương tự.
  3. Bộ lọc (filters): GTGD tối thiểu, sàn, ngành, (P2) điều kiện cơ bản từ `stock_snapshot`.
  4. Rủi ro (risk): stop_loss_pct, target_pct, max_position_pct.
  5. Xem trước config_json + mô tả luật bằng tiếng Việt tự sinh → lưu `status = 'draft'`.
- Engine: `run_backtest.py` + `generate_signals.py` đọc thêm chiến lược user `status IN ('backtesting','validated','live')` — interpreter `strategy_rules.py` mở rộng cho đủ các loại luật wizard hỗ trợ (đảm bảo mọi config wizard sinh ra đều chạy được).
- Lifecycle theo §9.4: nút "Chạy backtest" trên strategy detail → engine chạy → đạt tiêu chí (walk-forward, alpha > 0, ≥ 30 lệnh, không cờ overfit) thì user được chuyển `validated`; không đạt giữ `draft` kèm giải thích.
- UI `/strategies`: tách 2 nhóm "Hệ thống" / "Của tôi"; card có status badge.
- **Verify:** user tạo chiến lược MA20 cắt MA50 bằng wizard → backtest ra KPI → sinh được signal; user B không thấy chiến lược private của A; chiến lược config sai (wizard không cho phép) không thể submit.

### Step P2.7 — Hiệu suất tín hiệu thực tế + bảng xếp hạng
- Engine: `evaluate_signals.py` — với mọi signal đủ tuổi, tính `return_at_horizon_pct` tại horizon 5/10/20 phiên (theo `adj_close`), `hit_target`/`hit_stop` (chạm target trước hay stop trước) → upsert `signal_performance` (đã có từ P1). Gộp `real_user_outcome_pct` từ `trade_journal` signal_based (trung bình ẩn danh).
- Bảng `strategy_scorecard` (§14.3) + function `refresh_strategy_scorecard()`: live_win_rate, live_avg_return, `backtest_vs_live_gap` (chênh win rate backtest vs thực tế), total_signals, real_user_adoption, rank. Chạy nightly (thêm vào run EOD).
- UI `/strategies/leaderboard` (§14.4): bảng xếp hạng theo hiệu suất THỰC TẾ; cảnh báo cam khi gap lớn ("backtest đẹp nhưng thực tế kém"). Strategy detail thêm khối "Hiệu suất thực tế vs backtest".
- **Verify:** mọi signal ≥ 20 phiên tuổi có đủ 3 row horizon; scorecard khớp khi đối chiếu tay 1 chiến lược; leaderboard hiển thị đúng thứ hạng.

### Step P2.8 — Báo cáo lệnh nâng cao + báo cáo định kỳ
- Bảng `trade_periodic_reports` (§12.7): user_id, period (`2026-W24` / `2026-06`), period_type (week/month), win_rate, avg_pnl_pct, total_pnl, best/worst_trade_id, top_mistakes[], top_strengths[], avg_discipline_score, vs_benchmark_pct. RLS cá nhân.
- Function `generate_periodic_report(user_id, period_type, period)` — tổng hợp từ `trade_reports`; pg_cron chạy sáng thứ 2 (tuần) + mùng 1 (tháng) cho user có lệnh đóng trong kỳ.
- Thống kê hành vi (function/view phục vụ UI): tần suất từng mistake theo thời gian, win rate khi conviction cao vs thấp, hiệu suất theo chiến lược nguồn, "bán non bỏ lỡ tổng X%".
- Edge Function `render-report-pdf`: sinh PDF báo cáo kỳ (tùy chọn, sau khi UI xong).
- (Tùy chọn §12.6) `generation_method = 'rule_plus_llm'`: Edge Function gọi LLM viết lại `lessons_text` mượt hơn TỪ số liệu rule-based có sẵn — LLM không được bịa số; nếu lỗi/timeout giữ bản rule-based.
- UI `/reports` (§14.4 layout-spec): equity curve thực tế vs VN-Index, win rate theo thời gian, bar "top lỗi lặp lại" + "top điểm mạnh", discipline trung bình, hiệu suất theo chiến lược nguồn, list báo cáo kỳ + nút xuất PDF. Sidebar thêm "Báo cáo".
- **Verify:** user có ≥ 3 lệnh đóng trong tháng → sinh báo cáo tháng đúng số (đối chiếu `trade_reports`); widget Dashboard "top lỗi đang lặp" đổi sang đọc từ thống kê này.

### Step P2.9 — Sổ tay giao dịch (journaling) + tâm lý
- Bảng `journal_entries`: id, user_id, entry_date, trade_id (nullable FK `trade_journal`), mood (enum: `confident` / `neutral` / `anxious` / `fomo` / `fearful` / `frustrated`), content (text), tags (text[]), created_at. RLS cá nhân.
- UI: tab "Sổ tay" trong `/journal` (timeline theo ngày, soạn entry nhanh, gắn lệnh); ô "Ghi chú tâm lý" khi tạo/đóng lệnh tạo luôn entry.
- Thống kê tâm lý ở `/reports`: phân bố mood, win rate theo mood lúc vào lệnh, đối chiếu conviction (1–5, có từ P1) vs kết quả.
- **Verify:** viết entry gắn 1 lệnh → hiển thị timeline + trong `/journal/:id`; thống kê mood lên số đúng.

### Step P2.10 — (TÙY CHỌN — làm cuối, chỉ khi được yêu cầu) Intraday polling
`intraday_quotes` (§5.7) + engine polling 15s trong giờ giao dịch + nhãn realtime ở bảng giá. EOD vẫn là nguồn sự thật cho chỉ báo/tín hiệu. **Mặc định BỎ QUA** — chỉ build khi user yêu cầu rõ.

---

## 3. RLS — BẢNG MỚI PHASE 2

| Nhóm | Bảng | Policy |
|---|---|---|
| Thị trường | `fundamentals`, `corporate_actions`, `foreign_trading`, `strategy_scorecard`, `stock_snapshot` (nếu là bảng) | SELECT cho `authenticated`; ghi chỉ `auth_is_admin()`/service_role |
| Cá nhân | `saved_screens`, `paper_portfolios`, `paper_trades`, `paper_positions`, `paper_equity_history`, `trade_periodic_reports`, `journal_entries` | `FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid())` (bảng con paper join qua portfolio) |
| Hỗn hợp | `strategies` | giữ policy P1 cho system; thêm: owner CRUD của mình; SELECT chiến lược user khác chỉ khi `is_public AND status='validated'` |

Bật RLS trên MỌI bảng mới. Engine vẫn ghi bằng service_role.

---

## 4. ENGINE — RUN EOD MỞ RỘNG (thứ tự mới)

```
1. ingest prices EOD          (P1)
2. ingest index               (P1)
3. ingest foreign_trading     (P2.2)
4. compute indicators         (P1)
5. refresh stock_snapshot     (P2.3)
6. generate signals (system + user strategies) (P1 + P2.6)
7. scan alerts (đa điều kiện) (P1 + P2.4)
8. evaluate_signals → signal_performance       (P2.7)
9. refresh_strategy_scorecard                  (P2.7)
10. recalc_paper_portfolios                    (P2.5)
11. recalc_open_trade_pnl     (P1)
Theo quý: ingest_fundamentals + corporate_actions (P2.2)
```

## 5. POSTGRES FUNCTIONS MỚI (Phase 2)

- `run_screener(criteria_json)` — lọc trên `stock_snapshot`.
- `paper_buy(...)`, `paper_sell(...)` — giao dịch ảo, enforce T+2/lô 100/phí/thuế/risk limits. **Quan trọng nhất Phase 2, test kỹ như `generate_trade_report` ở P1.**
- `recalc_paper_portfolios()` — định giá EOD + equity history.
- `refresh_strategy_scorecard()` — denormalized nightly.
- `generate_periodic_report(user_id, period_type, period)` — báo cáo kỳ.

---

## 6. KHÔNG LÀM Ở PHASE 2 (tránh phình — tất cả là Phase 3)

ML dự báo, tối ưu tham số tự động (grid/walk-forward optimizer), market regime detection, phân tích danh mục nâng cao (VaR/correlation), broker API, cảnh báo Zalo/push. Realtime intraday chỉ làm nếu được yêu cầu rõ (P2.10).

---

## 7. TIÊU CHÍ HOÀN THÀNH PHASE 2 (Definition of Done)

✅ `sectors` đầy đủ, lọc ngành ở bảng giá.
✅ `fundamentals` ≥ 4 quý cho VN30; tab Cơ bản + Khối ngoại hiển thị dữ liệu thật.
✅ Screener lọc kết hợp cơ bản + kỹ thuật, lưu được bộ lọc, tạo được cảnh báo từ bộ lọc.
✅ Cảnh báo đa điều kiện (AND/OR, có điều kiện cơ bản) bắn đúng.
✅ Paper trading: mua/bán ảo đúng T+2/lô/phí/thuế, equity curve so VN-Index, tách biệt hoàn toàn sổ lệnh thật.
✅ User tự tạo chiến lược bằng wizard → backtest → validated → sinh tín hiệu.
✅ Leaderboard xếp hạng theo hiệu suất THỰC TẾ + cảnh báo gap backtest-vs-live.
✅ Báo cáo định kỳ tuần/tháng + thống kê hành vi (top lỗi lặp, bán non, conviction vs kết quả) + `/reports`.
✅ Sổ tay giao dịch + thống kê tâm lý.
✅ RLS kín cho mọi bảng mới (user A không thấy paper/screens/journal của B).
✅ Run EOD chạy đủ chuỗi mở rộng, idempotent.

---

## 8. PROMPT KHỞI ĐỘNG (dán vào Antigravity)

> Context: đọc `01-FUNCTIONAL-SPEC.md`, `02-LAYOUT-SPEC.md`, `05-PHASE2-BUILD-BRIEF.md`. Phase 1 đã xong và verify trên Supabase live (xem mục 1 brief Phase 2 để biết quy ước kỹ thuật bắt buộc).
>
> Nhiệm vụ: dựng **Phase 2** theo đúng thứ tự step ở mục 2 của brief. Bắt đầu từ **Step P2.1 (sectors)** và **Step P2.2 (fundamentals + foreign + corporate actions)**: sinh migration SQL + RLS, viết engine job ingest, bật tab Cơ bản/Khối ngoại. Dừng sau P2.2 để tôi review và verify trước khi sang P2.3.
>
> Ràng buộc: giá lưu theo đồng, `adj_close` cho mọi tính toán; Python 3.12 venv có sẵn ở `engine/.venv`, set `PYTHONUTF8=1`; engine ghi bằng service_role, frontend chỉ anon key + RLS; mọi tính toán tiền/P&L ở Postgres function; tuân thủ đặc thù VN (T+2, phí + thuế bán 0.1%, lô 100); KHÔNG dựng Phase 3.

> **Mẹo điều khiển:** ra lệnh từng Step, verify xong mới đi tiếp. Hai chỗ cần làm kỹ + test riêng: `paper_buy`/`paper_sell` (P2.5 — test chặn T+2, thiếu tiền, lô lẻ, vượt risk limit) và interpreter chiến lược wizard (P2.6 — mọi config wizard sinh ra phải chạy được trong backtest lẫn generate_signals).
