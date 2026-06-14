# PHASE 3 — BUILD BRIEF (ML/Quant + tự động hóa nâng cao)

> **Phiên bản:** 1.0 · **Ngày:** 13/06/2026
> **Tiền đề:** Phase 1 + Phase 2 HOÀN TẤT và verify trên project live (Supabase ref `qkhuzroigdnakihpnmve`). Đã có: 1.532 mã, ~38k phiên giá, ~520k chỉ báo, fundamentals (VN30×4 quý), foreign_trading, stock_snapshot, screener, paper trading, wizard chiến lược user, signal_performance + strategy_scorecard + leaderboard, báo cáo định kỳ + hành vi, sổ tay + tâm lý, intraday realtime. Chuỗi EOD 11 bước (`engine/run_eod.py`).
> **Cách dùng:** đưa file này + `01-FUNCTIONAL-SPEC.md` + `02-LAYOUT-SPEC.md` + `05-PHASE2-BUILD-BRIEF.md` vào context. Ra lệnh **từng Step (P3.1 → P3.7)**, verify xong mới sang bước kế.

---

## 0. MỤC TIÊU LÁT CẮT PHASE 3

Nâng nền tảng từ "phát hiện + mô phỏng + cải tiến" lên **tối ưu hóa định lượng có kiểm soát**:
**tối ưu tham số (walk-forward) → nhận diện chế độ thị trường → phân tích rủi ro danh mục → dự báo ML chống overfit → ML cạnh tranh trên hiệu suất THỰC → đa kênh cảnh báo → (tùy chọn, nhiều rào chắn) tự động đặt lệnh.**

Nguyên tắc giữ nguyên: **một lát cắt dọc chạy được** (DB + engine + UI) hơn nhiều mô hình rỗng. Mỗi bước ML/quant phải **chứng minh edge trên dữ liệu ngoài mẫu** trước khi lộ ra UI; nếu không vượt baseline thì giữ ở trạng thái thử nghiệm, KHÔNG đẩy tín hiệu cho user.

**Lằn ranh an toàn tối thượng:** mọi thứ Phase 3 là CÔNG CỤ HỖ TRỢ QUYẾT ĐỊNH, không phải lời khuyên đầu tư. Bước tự động đặt lệnh (P3.7) mặc định TẮT, chỉ bật khi user xác nhận rõ ràng + chiến lược đã chứng minh qua paper trading dài hạn + có kill switch.

---

## 1. NGỮ CẢNH KỸ THUẬT KẾ THỪA (BẮT BUỘC TUÂN THỦ)

Giữ mọi quy ước Phase 1/2 (xem mục 1 của `05-PHASE2-BUILD-BRIEF.md`). Bổ sung cho Phase 3:

- **DB:** migration `Supabase/migrations/`, đặt tên `2026MMDDxxxxxx_step_p3_<n>_<slug>.sql`. Áp qua Management API (header `User-Agent: curl/8.4.0`). Bật RLS mọi bảng mới.
- **Giá theo ĐỒNG**, `adj_close` cho mọi tính toán. Không rò rỉ tương lai (no look-ahead): mọi feature/label ML tính tại thời điểm t chỉ dùng dữ liệu ≤ t.
- **Engine Python 3.12** (`engine/.venv`). Thư viện ML mới cần wheel cho 3.12: ưu tiên `scikit-learn` (+ `numpy/pandas` đã có). Tránh model nặng/khó tái lập; nếu dùng gradient boosting chọn `lightgbm` (kiểm tra wheel 3.12). KHÔNG dùng GPU/deep learning ở bản đầu. Set `PYTHONUTF8=1`.
- **Backtest có sẵn:** `engine/backtest.py`, `run_backtest.py`, `process_backtest_queue.py`, interpreter `strategy_rules.py`. P3 tái dùng, KHÔNG viết lại.
- **Nguồn feature sẵn có:** `indicators` (RSI/MA/MACD/BB/VOL...), `fundamentals`, `foreign_trading`, `signals`, `signal_performance`, `index_history`. Đủ để dựng feature mà không cần nguồn mới.
- **Frontend:** React + Vite + TS + Tailwind tại `src/`. Anon key + RLS, tính toán nặng ở Postgres/engine. Chart: `recharts` (đã dùng). Realtime: `supabase_realtime` publication.
- **Tái lập (reproducibility):** mọi job ML phải log seed, khoảng thời gian train/test, phiên bản feature set, metric ngoài mẫu vào DB. Không có "magic number" ẩn.

⚠️ **Ops chặn build:** rotate service_role key, Supabase access token, anon key, Google OAuth secret (đã lộ trong chat từ Phase 1, vẫn CHƯA xoay). Broker API (P3.7) thêm secret mới — bắt buộc xoay trước.

---

## 2. THỨ TỰ DỰNG (theo step, verify từng bước)

### Step P3.1 — Tối ưu tham số chiến lược (walk-forward optimizer)
Rủi ro thấp nhất, dựa thẳng vào backtest sẵn có. Cho mỗi chiến lược, quét lưới tham số (vd MA nhanh/chậm, ngưỡng RSI, stop/target) bằng **walk-forward** (train k cửa sổ → chọn tham số tốt → test cửa sổ kế), chống overfit.
- Bảng `strategy_optimizations` (strategy_id, param_grid_json, best_params_json, in_sample_metric, out_sample_metric, overfit_flag, n_combinations, walk_forward_windows, created_at). RLS: theo owner chiến lược.
- Engine: `optimize_strategy.py` — sinh lưới từ `config_json` của chiến lược, chạy `backtest.py` cho từng tổ hợp trên từng cửa sổ; chọn theo metric ngoài mẫu (vd Sharpe/alpha test), gắn `overfit_flag` khi gap in-sample vs out-sample lớn. Hàng đợi như `process_backtest_queue`.
- UI `/strategies/:id`: tab "Tối ưu" — bảng kết quả lưới (sắp theo metric test), nút "Áp tham số tốt nhất" (tạo bản chiến lược mới `draft` với best_params, KHÔNG ghi đè bản gốc), cảnh báo cam khi `overfit_flag`.
- **Verify:** chạy optimizer cho 1 chiến lược MA → ra ≥ N tổ hợp có metric in/out-sample; tổ hợp overfit bị gắn cờ; áp best_params sinh chiến lược draft chạy backtest được.

### Step P3.2 — Nhận diện chế độ thị trường (market regime)
Phân loại trạng thái thị trường để bật/tắt chiến lược theo bối cảnh.
- Bảng `market_regimes` (date, regime, trend (`up`/`down`/`side`), volatility (`high`/`low`), breadth_pct, vnindex_vs_ma200, note). PK `date`. Tính EOD.
- Engine: `detect_regime.py` — từ `index_history` (VN-Index vs MA50/MA200, độ dốc), độ rộng thị trường (% mã > MA50 từ `indicators`/`stock_snapshot`), biến động (ATR/độ lệch chuẩn lợi suất). Phân loại bằng luật minh bạch (mặc định) — KHÔNG dùng black-box ở bước này.
- `strategies.config_json` thêm khóa tùy chọn `preferred_regimes` (mảng). `generate_signals` lọc: chỉ phát tín hiệu khi regime hiện tại nằm trong `preferred_regimes` (nếu có khai báo). Thêm bước `detect_regime` vào run EOD (trước generate signals).
- UI: widget Dashboard "Chế độ thị trường hôm nay" (badge màu + giải thích); `/strategies` hiển thị regime ưa thích của từng chiến lược.
- **Verify:** `market_regimes` có chuỗi ≥ 200 phiên gần nhất, phân loại đối chiếu tay vài giai đoạn (vd downtrend rõ → `down`); chiến lược khai báo `preferred_regimes` không phát tín hiệu khi lệch regime.

### Step P3.3 — Phân tích rủi ro danh mục (correlation, allocation, VaR)
Áp cho cả sổ lệnh thật lẫn paper portfolio.
- Function Postgres/engine: ma trận tương quan lợi suất giữa các vị thế mở (cửa sổ 60–120 phiên), đóng góp rủi ro từng vị thế, **VaR** danh mục (historical 95%/99% + parametric), tập trung ngành.
- Bảng `portfolio_risk_snapshots` (scope (`real`/`paper`), portfolio_id nullable, user_id, date, var_95, var_99, annualized_vol, max_pair_corr, top_concentration_json, suggestions_json). RLS cá nhân. Tính EOD.
- UI `/reports` (hoặc tab "Rủi ro" ở `/paper` và sổ lệnh): heatmap tương quan, thanh đóng góp rủi ro, số VaR (đồng + %), cảnh báo khi tập trung ngành/tương quan cao vượt ngưỡng `profiles` (tái dùng risk settings P2.4 + thêm `max_sector_concentration_pct`).
- **Verify:** danh mục ≥ 3 vị thế có VaR + ma trận tương quan đúng (đối chiếu tay 1 cặp); cảnh báo bật khi 2 mã tương quan > 0.8.

### Step P3.4 — Mô hình ML dự báo xu hướng (chống overfit) ⭐
Bước khó nhất. Coi dự báo ML là MỘT nguồn tín hiệu, phải vượt baseline mới được dùng.
- Feature: từ `indicators` + `fundamentals` + `foreign_trading` + regime (P3.2), chuẩn hóa, **không rò rỉ tương lai**. Label: hướng/biên độ lợi suất forward tại horizon (vd 10 phiên) theo `adj_close`.
- Tách **time-series walk-forward** (train quá khứ → test tương lai, không trộn ngẫu nhiên); chống leakage (không dùng feature tính từ dữ liệu sau t). Model bản đầu: logistic/gradient boosting nhẹ, log seed.
- Bảng `ml_models` (id, name, feature_set_version, horizon, trained_from, trained_to, oos_metric_json (accuracy/AUC/Sharpe chiến lược theo dự báo), beats_baseline bool, seed, status (`experimental`/`validated`/`retired`)). Bảng `ml_predictions` (model_id, symbol, date, pred_direction, pred_score, realized_outcome nullable). RLS thị trường (đọc authenticated, ghi service_role).
- Engine: `ml_features.py` (dựng feature, kiểm tra leakage), `train_model.py` (walk-forward, lưu `ml_models` + metric OOS, set `beats_baseline` so với naive momentum/buy-hold), `ml_predict.py` (EOD: sinh `ml_predictions` cho universe). Chỉ model `validated` (beats_baseline + OOS ổn định) mới được predict ra UI.
- **Verify:** train 1 model → có metric OOS lưu DB; model KHÔNG vượt baseline bị giữ `experimental` + KHÔNG sinh prediction hiển thị; model vượt baseline sinh `ml_predictions`, đối chiếu vài dự báo với kết quả thực sau horizon.

### Step P3.5 — ML cạnh tranh trên hiệu suất thực + tích hợp leaderboard
- Bọc model `validated` thành một "chiến lược" nguồn ML (owner hệ thống): từ `ml_predictions` sinh `signals` (entry khi pred_direction up + score ≥ ngưỡng). Đi qua đúng đường ống P2.7: `evaluate_signals` → `signal_performance` → `strategy_scorecard` → `/strategies/leaderboard`.
- Hiển thị model ML trên leaderboard CÙNG cảnh báo gap backtest-vs-live như chiến lược thường. Strategy detail ML thêm khối "Độ tin cậy mô hình" (OOS metric, beats_baseline, ngày train, drift cảnh báo khi live lệch OOS).
- **Verify:** model ML xuất hiện trên leaderboard, xếp hạng theo hiệu suất THỰC; khi live kém OOS rõ rệt → cảnh báo drift; user B vẫn bị chặn theo RLS như chiến lược thường.

### Step P3.6 — Cảnh báo đa kênh (Zalo / Web Push)
Mở rộng phát cảnh báo ngoài email (đã có Edge Function `send-alert-emails`).
- Bảng `notification_channels` (user_id, channel (`email`/`web_push`/`zalo`), config_json (web push subscription / zalo user id), enabled). RLS cá nhân. `profiles` thêm `notification_prefs`.
- Web Push: VAPID keys (secret ở Edge Function env), service worker phía frontend, lưu subscription. Zalo: Zalo OA API (token ở env), gửi theo `zalo user id` đã liên kết.
- Edge Function `dispatch-alerts`: khi có `alerts_triggered` mới, fan-out theo kênh user bật; lỗi 1 kênh không chặn kênh khác; tôn trọng cooldown.
- UI: trang "Cài đặt thông báo" (bật/tắt kênh, đăng ký web push, liên kết Zalo). Toggle theo loại sự kiện (tín hiệu / cảnh báo giá / báo cáo kỳ / GDKHQ).
- **Verify:** bật web push trên 1 trình duyệt → tạo điều kiện cảnh báo thỏa → nhận push; tắt kênh → không nhận; email vẫn chạy song song.

### Step P3.7 — (TÙY CHỌN, RỦI RO CAO — làm cuối, chỉ khi user yêu cầu rõ + chấp nhận rủi ro) Tự động đặt lệnh qua broker API
**Mặc định KHÔNG build.** Chỉ làm khi user xác nhận rõ ràng. Nhiều rào chắn bắt buộc:
- **Điều kiện kích hoạt:** chỉ chiến lược `validated` đã chứng minh qua paper trading ≥ 3 tháng với hiệu suất dương; user bật thủ công per-strategy (`auto_execute = true`) + xác nhận điều khoản rủi ro.
- **Kill switch + giới hạn cứng:** nút ARM/DISARM toàn cục; trần `max_position_pct`, `max_open_positions`, `max_daily_orders`, `max_order_value`; chặn khi vượt drawdown danh mục. Lệnh tự động ghi `broker_orders` (status, idempotency_key, risk_check_json) trước khi gửi.
- **Dry-run mặc định:** chế độ giả lập gửi (không đặt thật) bật sẵn; chuyển "thật" cần xác nhận lần hai.
- Edge Function/engine `execute_orders.py`: đọc tín hiệu của chiến lược `auto_execute`, chạy pre-trade risk check, gọi broker API (token ở env, KHÔNG commit), log đầy đủ, gửi cảnh báo mỗi lệnh.
- **Verify (dry-run):** tín hiệu chiến lược auto → sinh `broker_orders` ở dry-run + cảnh báo; vượt giới hạn rủi ro → bị chặn (không tạo order); DISARM → dừng mọi đặt lệnh.

---

## 3. RLS — BẢNG MỚI PHASE 3

| Nhóm | Bảng | Policy |
|---|---|---|
| Thị trường | `market_regimes`, `ml_models`, `ml_predictions` | SELECT cho `authenticated`; ghi chỉ `auth_is_admin()`/service_role |
| Cá nhân | `strategy_optimizations` (theo owner chiến lược), `portfolio_risk_snapshots`, `notification_channels`, `broker_orders` | `USING (user_id = auth.uid()) WITH CHECK (...)` |

Bật RLS trên MỌI bảng mới. Engine vẫn ghi bằng service_role.

---

## 4. ENGINE — RUN EOD MỞ RỘNG (chèn thêm vào chuỗi 11 bước hiện tại)

```
... (giữ 1–11 của Phase 2) ...
+ detect_regime            (P3.2) — trước generate signals
+ ml_predict (model validated) (P3.4) — sau indicators, trước generate signals
+ portfolio_risk_snapshots (P3.3) — sau recalc paper/real
Theo lịch riêng (KHÔNG trong EOD): optimize_strategy (hàng đợi), train_model (định kỳ/tay),
  dispatch-alerts (event-driven), execute_orders (chỉ khi P3.7 bật).
```
Mọi bước idempotent. ML predict chỉ chạy với model `validated`.

## 5. POSTGRES FUNCTIONS / EDGE FUNCTIONS MỚI

- `refresh_portfolio_risk(scope, portfolio_id)` — VaR/correlation/concentration (P3.3).
- (engine) optimizer, regime, ML train/predict (logic nặng ở engine, KHÔNG ở frontend).
- Edge: `dispatch-alerts` (đa kênh), `execute_orders` (P3.7, có risk gate).

---

## 6. KHÔNG LÀM Ở PHASE 3 (tránh phình)

HFT/đánh tần suất cao; phái sinh/quyền chọn; deep learning/LLM dự báo giá; robo-advisor tự quản tiền; đa thị trường (ngoài VN); social/copy-trading. Broker auto-execute chỉ làm khi yêu cầu rõ + chấp nhận rủi ro (P3.7).

---

## 7. TIÊU CHÍ HOÀN THÀNH PHASE 3 (Definition of Done)

✅ Optimizer walk-forward chạy, gắn cờ overfit, áp best_params an toàn (không ghi đè bản gốc).
✅ `market_regimes` cập nhật EOD; chiến lược lọc tín hiệu theo regime ưa thích.
✅ Phân tích rủi ro danh mục: VaR + tương quan + tập trung, có cảnh báo ngưỡng.
✅ ML có kiểm định OOS chặt; model không vượt baseline KHÔNG ra tín hiệu; chống leakage.
✅ ML cạnh tranh trên leaderboard theo hiệu suất THỰC + cảnh báo drift.
✅ Cảnh báo đa kênh (email + web push + Zalo) theo tùy chọn user.
✅ (Nếu làm P3.7) Tự động đặt lệnh có kill switch, giới hạn cứng, dry-run mặc định, log đầy đủ.
✅ RLS kín mọi bảng mới; reproducibility (seed/khoảng thời gian/metric) lưu DB.

---

## 8. PROMPT KHỞI ĐỘNG (dán vào Antigravity)

> Context: đọc `01-FUNCTIONAL-SPEC.md`, `02-LAYOUT-SPEC.md`, `05-PHASE2-BUILD-BRIEF.md`, `06-PHASE3-BUILD-BRIEF.md`. Phase 1+2 đã xong và verify trên Supabase live.
>
> Nhiệm vụ: dựng **Phase 3** theo thứ tự step mục 2. Bắt đầu **Step P3.1 (walk-forward optimizer)**: migration + RLS + engine `optimize_strategy.py` (tái dùng `backtest.py`) + tab "Tối ưu" ở strategy detail. Dừng sau P3.1 để review/verify trước khi sang P3.2.
>
> Ràng buộc: giá theo đồng, `adj_close`; KHÔNG rò rỉ tương lai trong feature/label ML; Python 3.12 venv (`engine/.venv`), `PYTHONUTF8=1`; engine ghi service_role, frontend anon + RLS; mọi mô hình phải vượt baseline OOS mới ra tín hiệu; broker auto-execute (P3.7) mặc định TẮT.

> **Mẹo điều khiển:** ra lệnh từng Step, verify xong mới đi tiếp. Hai chỗ nguy hiểm cần test riêng kỹ: ML chống overfit/leakage (P3.4 — model kém phải bị chặn khỏi UI) và auto-execute (P3.7 — kill switch + giới hạn cứng + dry-run phải chặn đúng).
