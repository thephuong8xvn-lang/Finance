# CHỨNG KHOÁN VN — NỀN TẢNG TÍN HIỆU & PHÂN TÍCH ĐẦU TƯ — FUNCTIONAL SPECIFICATION

> **Phiên bản:** 1.0 · **Ngày:** 11/06/2026 · **Trạng thái:** Draft cho Phase 1
> **Stack:** React + Vite + TypeScript / TailwindCSS / Supabase (Postgres + Auth + Storage + Edge Functions + pg_cron) / Python data engine (vnstock) / Vercel / Antigravity IDE
> **Đối tượng đọc:** Antigravity agent (sinh database schema, RLS, Edge Functions, frontend code) + đội phát triển con người
> **Loại sản phẩm:** Công cụ **tín hiệu & cảnh báo đầu tư** — phân tích, đưa tín hiệu, người dùng tự quyết định và đặt lệnh thủ công qua app công ty chứng khoán. KHÔNG tự động đặt lệnh ở Phase 1.

---

## ⚠️ TUYÊN BỐ MIỄN TRỪ (BẮT BUỘC HIỂN THỊ TRONG APP)

- **Không hệ thống nào đảm bảo lợi nhuận.** App là công cụ hỗ trợ phân tích, KHÔNG phải lời khuyên đầu tư. Người dùng tự chịu trách nhiệm với mọi quyết định.
- Mục tiêu: tăng xác suất ra quyết định tốt, áp kỷ luật, học từ chính giao dịch của mình — KHÔNG hứa hẹn chắc thắng.
- Tín hiệu chỉ đáng tin sau khi qua backtest + kiểm định out-of-sample + tính đủ phí/thuế/trượt giá.
- Disclaimer hiển thị: footer mọi trang + banner đầu trang Tín hiệu + checkbox xác nhận khi đăng ký.

---

## MỤC LỤC

1. [Tổng quan & nguyên tắc](#1-tổng-quan--nguyên-tắc)
2. [Phase plan](#2-phase-plan)
3. [Kiến trúc tổng thể](#3-kiến-trúc-tổng-thể)
4. [Auth & phân quyền (RLS)](#4-auth--phân-quyền-rls)
5. [Module Dữ liệu thị trường](#5-module-dữ-liệu-thị-trường)
6. [Module Chỉ báo & Phân tích kỹ thuật](#6-module-chỉ-báo--phân-tích-kỹ-thuật)
7. [Module Phân tích cơ bản & Bộ lọc cổ phiếu](#7-module-phân-tích-cơ-bản--bộ-lọc-cổ-phiếu)
8. [Module Chiến lược & Tín hiệu](#8-module-chiến-lược--tín-hiệu)
9. [Module Backtest & Kiểm định](#9-module-backtest--kiểm-định)
10. [Module Cảnh báo](#10-module-cảnh-báo)
11. [Module Sổ lệnh & Mô phỏng giao dịch](#11-module-sổ-lệnh--mô-phỏng-giao-dịch)
12. [Module Báo cáo lệnh & Phân tích sau giao dịch](#12-module-báo-cáo-lệnh--phân-tích-sau-giao-dịch) ⭐ TRỌNG TÂM MỚI
13. [Module Quản trị rủi ro](#13-module-quản-trị-rủi-ro)
14. [Module Vòng lặp cải tiến thuật toán](#14-module-vòng-lặp-cải-tiến-thuật-toán)
15. [Module Dashboard & Báo cáo](#15-module-dashboard--báo-cáo)
16. [Nguồn dữ liệu & Pipeline](#16-nguồn-dữ-liệu--pipeline)
17. [Quy ước kỹ thuật chung](#17-quy-ước-kỹ-thuật-chung)
18. [Danh sách enum & lookup](#18-danh-sách-enum--lookup)

---

## 1. TỔNG QUAN & NGUYÊN TẮC

### 1.1. Bối cảnh

Ứng dụng web phân tích thị trường chứng khoán Việt Nam (HOSE / HNX / UPCOM), đưa ra **tín hiệu & cảnh báo đầu tư** dựa trên 3 lớp phân tích (kỹ thuật + cơ bản + ML), được kiểm chứng bằng backtest nghiêm ngặt, và **cải tiến liên tục** nhờ học từ chính kết quả giao dịch thực tế của người dùng.

**Người dùng chính:** nhà đầu tư cá nhân VN, tự đặt lệnh qua app công ty chứng khoán (SSI, VNDirect, TCBS, DNSE...). App đóng vai trò "trợ lý phân tích + huấn luyện viên kỷ luật".

**Điểm khác biệt cốt lõi (USP):** vòng lặp đóng — *Tín hiệu → Giao dịch thật → Báo cáo phân tích sau lệnh → Cải tiến thuật toán*. App không chỉ phát tín hiệu mà còn chấm điểm chính nó và giúp người dùng sửa lỗi.

### 1.2. Đặc thù thị trường VN (BẮT BUỘC mã hóa vào hệ thống)

- **Biên độ dao động giá:** HOSE ±7%, HNX ±10%, UPCOM ±15% (ngày thường); ngày chào sàn / sau nghỉ dài có biên độ khác.
- **Chu kỳ thanh toán T+2** (tiền/cổ về chiều T+2) → không bán được ngay trong phiên mua. Backtest & sổ lệnh phải tôn trọng.
- **Phí giao dịch** ~0.1%–0.35%/chiều (tùy CTCK) + **thuế bán 0.1%** trên giá trị bán. Phải tính vào mọi P&L và backtest.
- **Lô giao dịch:** lô chẵn 100 cổ phiếu (HOSE); lô lẻ giao dịch riêng.
- **Giá tham chiếu / trần / sàn** tính theo phiên; làm tròn bước giá (tick size) theo khung giá.
- **Giới hạn sở hữu nước ngoài (room ngoại)** — dữ liệu phụ trợ cho phân tích.
- **Thanh khoản thấp ở midcap/penny** → trượt giá (slippage) lớn, cần mô hình hóa trong backtest.

### 1.3. Nguyên tắc thiết kế

1. **Dữ liệu sạch là tiên quyết.** Sai dữ liệu → mọi tín hiệu vô nghĩa. Giá phải điều chỉnh cổ tức/chia tách (adjusted). Tránh survivorship bias (lưu cả mã đã hủy niêm yết).
2. **Mọi tín hiệu phải truy vết được (auditable).** Mỗi tín hiệu lưu: chiến lược nào, tham số gì, dữ liệu tại thời điểm nào sinh ra. Không có "hộp đen".
3. **Backtest tính đủ chi phí thực tế.** Phí + thuế + slippage + T+. Một chiến lược chỉ có ý nghĩa nếu thắng VN-Index *sau* chi phí.
4. **Chống overfitting là kỷ luật bắt buộc**, không phải tùy chọn. Mọi chiến lược qua walk-forward / out-of-sample trước khi gắn nhãn "đã kiểm chứng".
5. **Quản trị rủi ro > chỉ báo.** Mỗi tín hiệu đi kèm stop-loss, target, định cỡ vị thế.
6. **Học từ thực tế.** Báo cáo sau lệnh feed ngược vào đánh giá chất lượng tín hiệu (`signal_performance`) → cải tiến.
7. **Postgres-native cho tính nhất quán.** Logic giao dịch ảo, tính P&L, refresh metrics ở Postgres function/trigger. Edge Functions cho việc cần Node/Deno (gọi API ngoài, gửi email, sinh PDF). Python engine cho ingestion + tính chỉ báo nặng + backtest.
8. **RLS chặt:** mỗi người dùng chỉ thấy dữ liệu cá nhân (danh mục, sổ lệnh, cảnh báo, chiến lược riêng). Dữ liệu thị trường (giá, chỉ báo, mã) đọc công khai.
9. **Tiếng Việt có dấu cho UI, tiếng Anh cho code/identifier.**

### 1.4. Bộ giá trị UX

- Font: Be Vietnam Pro (hỗ trợ dấu VN) — fallback Inter.
- Số tiền VND: `1.250.000 ₫` (dấu chấm phân nghìn). Giá cổ phiếu hiển thị nghìn đồng: `25.5` (= 25.500đ) theo quy ước bảng giá VN, ghi rõ đơn vị.
- Màu giá theo quy ước sàn VN: **xanh lá = tăng, đỏ = giảm, vàng/tím = trần/sàn, tham chiếu = vàng**. (Đây là ngoại lệ có chủ đích với "ít dùng màu" — vì NĐT VN đọc bảng giá theo màu.)
- Ngày `dd/MM/yyyy`. Số dùng `tabular-nums`.
- % lãi/lỗ luôn có dấu +/- và màu tương ứng.

---

## 2. PHASE PLAN

Bộ tài liệu đặc tả **toàn bộ** hệ thống. Build chia 3 phase. Mỗi feature/bảng gắn tag `[P1]`, `[P2]`, `[P3]`.

### Phase 1 — Nền tảng dữ liệu + tín hiệu kỹ thuật + sổ lệnh (2–3 tháng)

Mục tiêu: có dữ liệu thật sạch, tín hiệu kỹ thuật đã backtest, người dùng ghi được lệnh và nhận báo cáo sau lệnh.

- ✓ Auth (email + Google) + hồ sơ + RLS
- ✓ Ingestion vnstock: danh sách mã + giá lịch sử (adjusted) + cập nhật EOD hằng ngày
- ✓ Bảng giá thị trường + tìm kiếm mã + trang chi tiết cổ phiếu
- ✓ Biểu đồ TradingView nhúng
- ✓ Tính chỉ báo kỹ thuật cốt lõi (MA, EMA, RSI, MACD, Bollinger, Volume)
- ✓ Chiến lược rule-based + sinh tín hiệu
- ✓ **Backtest engine** (đủ phí/thuế/slippage/T+) + báo cáo Sharpe/drawdown/so VN-Index
- ✓ Cảnh báo cơ bản (điều kiện chỉ báo / giá) + thông báo in-app + email
- ✓ Watchlist
- ✓ **Sổ lệnh** (ghi lệnh mua/bán thật) + **Báo cáo lệnh & phân tích sau giao dịch** ⭐
- ✓ Quản trị rủi ro cơ bản (stop-loss / target / định cỡ vị thế gợi ý)
- ✓ Dashboard cá nhân

### Phase 2 — Phân tích cơ bản + mô phỏng + cải tiến (3–5 tháng)

- ✓ Dữ liệu cơ bản (BCTC, P/E, P/B, ROE...) + bộ lọc cổ phiếu (screener)
- ✓ Mô phỏng giao dịch danh mục ảo (paper trading) tách biệt sổ lệnh thật
- ✓ Thư viện chiến lược + trình tạo chiến lược không-code (chọn chỉ báo + điều kiện)
- ✓ Theo dõi hiệu suất tín hiệu thực tế (`signal_performance`) + bảng xếp hạng chiến lược
- ✓ Báo cáo lệnh nâng cao: phân tích lỗi theo tag, thống kê hành vi (bán non, giữ lâu, không cắt lỗ)
- ✓ Cảnh báo nâng cao (đa điều kiện, kết hợp chỉ báo + cơ bản)
- ✓ Sổ tay giao dịch (journaling) + tâm lý giao dịch

### Phase 3 — ML/Quant + tự động hóa nâng cao (6–12 tháng)

- ✓ Mô hình ML dự báo xu hướng (có kiểm định chặt, chống overfit)
- ✓ Tối ưu tham số chiến lược tự động (grid/walk-forward)
- ✓ Phát hiện chế độ thị trường (market regime) + bật/tắt chiến lược theo regime
- ✓ Phân tích danh mục nâng cao (tương quan, phân bổ rủi ro, VaR)
- ✓ (Tùy chọn, có cảnh báo rủi ro) tích hợp broker API đặt lệnh bán tự động — CHỈ sau khi chiến lược chứng minh hiệu quả qua paper trading dài hạn
- ✓ Cảnh báo Zalo / push notification

> **Quy ước:** Antigravity build từng phase, không build tất cả cùng lúc. Phase 1 là điều kiện đủ để app có giá trị.

---

## 3. KIẾN TRÚC TỔNG THỂ

```mermaid
flowchart TD
    subgraph FE["FRONTEND — React + Vite + TS + Tailwind"]
        A1[Dashboard]
        A2["Bảng giá / Chi tiết CP + TradingView"]
        A3["Tín hiệu & Cảnh báo"]
        A4["Sổ lệnh & Báo cáo lệnh"]
        A5["Backtest viewer / Screener"]
    end
    subgraph SB["SUPABASE"]
        B1[Auth + RLS]
        B2[(Postgres)]
        B3[Edge Functions]
        B4[pg_cron]
    end
    subgraph PY["PYTHON DATA ENGINE (job định kỳ)"]
        C1[Ingestion vnstock]
        C2[Tính chỉ báo]
        C3[Sinh tín hiệu]
        C4[Backtest + kiểm định]
        C5[Quét cảnh báo]
        C6[Đánh giá hiệu suất tín hiệu]
    end
    TV["TradingView Widget"]
    FE -->|supabase-js| SB
    A2 -.nhúng.-> TV
    PY -->|ghi/đọc| B2
    B4 -->|trigger| PY
    C1 -.gọi.-> VN["vnstock / TCBS / VCI"]
```

**Phân vai rõ ràng:**
- **TradingView** = phần NHÌN (biểu đồ nến trực quan). KHÔNG cấp dữ liệu số để tính toán.
- **Python engine + vnstock** = phần TÍNH (OHLCV thật, chỉ báo, tín hiệu, backtest).
- **Supabase Postgres** = nguồn sự thật (single source of truth) cho dữ liệu + tín hiệu + sổ lệnh.
- **Edge Functions** = gửi email cảnh báo, sinh PDF báo cáo lệnh, gọi API phụ.

### 3.1. Cách Python engine chạy

Phase 1: chạy như **scheduled job** (GitHub Actions cron hoặc Supabase Edge Function gọi container / máy chủ nhỏ) sau giờ đóng cửa (15h15 hằng ngày):
1. Ingest giá EOD mới → `price_history`.
2. Tính lại chỉ báo → `indicators`.
3. Chạy chiến lược active → sinh `signals` mới.
4. Quét `alert_rules` → tạo `alerts_triggered` + đẩy email.
5. Cập nhật `signal_performance` cho tín hiệu cũ đã đủ thời gian đánh giá.

---

## 4. AUTH & PHÂN QUYỀN (RLS)

### 4.1. Mô hình (đơn giản hơn CRM — chủ yếu là dữ liệu cá nhân)

Supabase Auth: đăng ký/đăng nhập email + Google OAuth. Mỗi user sở hữu dữ liệu riêng. Có thêm role `admin` để quản lý dữ liệu thị trường, chiến lược hệ thống, và xem thống kê tổng.

| Role | Mô tả |
|---|---|
| `user` | Nhà đầu tư — toàn quyền với dữ liệu của chính mình |
| `admin` | Quản trị — quản mã/giá/chiến lược hệ thống, xem analytics tổng (ẩn danh) |

### 4.2. Phân loại dữ liệu theo quyền đọc

| Nhóm bảng | Quyền |
|---|---|
| **Thị trường công khai** (`symbols`, `price_history`, `fundamentals`, `indicators`, chiến lược hệ thống, tín hiệu hệ thống) | Đọc công khai cho mọi user đã đăng nhập; chỉ `admin`/Python engine (service_role) được ghi |
| **Cá nhân** (`watchlist`, `alert_rules`, `trade_journal`, `trade_reports`, `portfolios`, `user_strategies`...) | Chỉ chủ sở hữu đọc/ghi (RLS theo `user_id = auth.uid()`) |

### 4.3. RLS pattern

```sql
-- Bảng cá nhân: chỉ chủ sở hữu
CREATE POLICY own_rows ON trade_journal
  FOR ALL USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- Bảng thị trường: đọc cho mọi user đăng nhập, ghi chỉ service_role/admin
CREATE POLICY market_read ON price_history
  FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY market_write ON price_history
  FOR INSERT WITH CHECK (auth_is_admin());
```

Helper `auth_is_admin()` kiểm tra role trong bảng `profiles`. Python engine ghi bằng `service_role key` (bypass RLS, chỉ chạy ở backend).

### 4.4. Bảng `profiles` `[P1]`

| Field | Type | Note |
|---|---|---|
| id | uuid PK | = auth.users.id |
| email | text | |
| full_name | text | |
| avatar_url | text | Supabase Storage |
| role | enum | `user` / `admin`, default `user` |
| default_capital | numeric | vốn mặc định để gợi ý định cỡ vị thế |
| risk_per_trade_pct | numeric | % rủi ro tối đa mỗi lệnh, default 2% |
| broker_fee_pct | numeric | phí CTCK của user, default 0.15% |
| accepted_disclaimer_at | timestamptz | thời điểm xác nhận miễn trừ |
| created_at, updated_at | timestamptz | |

---

## 5. MODULE DỮ LIỆU THỊ TRƯỜNG

### 5.1. Triết lý

Đây là nền móng. Mọi thứ khác phụ thuộc dữ liệu ở đây đúng. Ưu tiên: đúng > đủ > nhanh.

### 5.2. Sơ đồ thực thể

```mermaid
erDiagram
    EXCHANGES ||--o{ SYMBOLS : ""
    SECTORS ||--o{ SYMBOLS : ""
    SYMBOLS ||--o{ PRICE_HISTORY : "1-N"
    SYMBOLS ||--o{ INTRADAY_QUOTES : "1-N"
    SYMBOLS ||--o{ FUNDAMENTALS : "1-N theo quý"
    SYMBOLS ||--o{ INDICATORS : "1-N"
    SYMBOLS ||--o{ CORPORATE_ACTIONS : ""
    SYMBOLS ||--o{ FOREIGN_TRADING : ""
```

### 5.3. Bảng `exchanges` `[P1]` (lookup)

| Field | Type | Note |
|---|---|---|
| code | text PK | `HOSE` / `HNX` / `UPCOM` |
| name | text | "Sở GDCK TP.HCM"... |
| price_limit_pct | numeric | biên độ thường: 7 / 10 / 15 |
| lot_size | int | lô chẵn, default 100 |

### 5.4. Bảng `sectors` `[P1]` (lookup, ICB/GICS rút gọn)

| Field | Type | Note |
|---|---|---|
| id | uuid PK | |
| code | text UNIQUE | `banking`, `real_estate`, `steel`, `securities`, `retail`... |
| name_vi | text | "Ngân hàng", "Bất động sản"... |
| parent_id | uuid FK | nullable, cho sub-ngành |

### 5.5. Bảng `symbols` `[P1]`

| Field | Type | Note |
|---|---|---|
| symbol | text PK | mã CK, vd `VNM`, `HPG`, `SSI` |
| exchange_code | text FK | |
| company_name | text | "CTCP Sữa Việt Nam" |
| sector_id | uuid FK | nullable |
| listed_date | date | ngày niêm yết |
| delisted_date | date | nullable — **bắt buộc lưu để tránh survivorship bias** |
| is_active | boolean | còn niêm yết không |
| outstanding_shares | bigint | số CP lưu hành (cho market cap) |
| foreign_room_pct | numeric | room ngoại tối đa |
| index_membership | text[] | `['VN30','VNINDEX']`... |
| tv_symbol | text | mã TradingView, vd `HOSE:VNM` (để nhúng widget) |
| updated_at | timestamptz | |

### 5.6. Bảng `price_history` `[P1]` (cốt lõi)

| Field | Type | Note |
|---|---|---|
| symbol | text FK | |
| date | date | phiên giao dịch |
| open, high, low, close | numeric | giá thô (nghìn đồng hoặc đồng — thống nhất 1 đơn vị, ghi rõ) |
| adj_close | numeric | **giá đóng cửa điều chỉnh cổ tức/chia tách** — dùng cho mọi tính toán chỉ báo/backtest |
| volume | bigint | khối lượng khớp |
| value | numeric | giá trị giao dịch (tỷ đồng) |
| PK | (symbol, date) | |

**Quy tắc:** chỉ báo và backtest dùng `adj_close`. Hiển thị bảng giá dùng giá thô. Index trên `(symbol, date)` + `(date)`.

### 5.7. Bảng `intraday_quotes` `[P2]` (giá trong phiên, nếu cần realtime)

| Field | Type | Note |
|---|---|---|
| symbol | text FK | |
| ts | timestamptz | thời điểm |
| price | numeric | giá khớp gần nhất |
| ref_price, ceil_price, floor_price | numeric | tham chiếu / trần / sàn phiên |
| change_pct | numeric | % so tham chiếu |
| total_volume | bigint | |
| bid_price, ask_price | numeric | giá mua/bán tốt nhất |

Phase 1 có thể bỏ qua realtime, dùng EOD. Phase 2 thêm polling 15s từ nguồn.

### 5.8. Bảng `corporate_actions` `[P2]`

| Field | Type | Note |
|---|---|---|
| id | uuid PK | |
| symbol | text FK | |
| ex_date | date | ngày giao dịch không hưởng quyền |
| type | enum | `cash_dividend` / `stock_dividend` / `stock_split` / `rights_issue` |
| ratio | numeric | tỷ lệ |
| value | numeric | giá trị (cổ tức tiền) |
| note | text | |

Dùng để tính `adj_close` và cảnh báo ngày GDKHQ.

### 5.9. Bảng `foreign_trading` `[P2]`

| Field | Type | Note |
|---|---|---|
| symbol, date | FK | |
| buy_volume, sell_volume | bigint | KL khối ngoại mua/bán |
| net_value | numeric | giá trị ròng (mua - bán) |
| current_room_pct | numeric | room còn lại |

### 5.10. UI chính

- **`/market`** — Bảng giá: list mã theo sàn/ngành/nhóm chỉ số, cột giá + %thay đổi (màu), KL, GTGD. Lọc & sắp xếp. Tìm kiếm Ctrl+K.
- **`/stocks/:symbol`** — Chi tiết: header giá + %; tabs Biểu đồ (TradingView) / Chỉ báo / Cơ bản / Tín hiệu / Khối ngoại / Tin & sự kiện.

---

## 6. MODULE CHỈ BÁO & PHÂN TÍCH KỸ THUẬT

### 6.1. Triết lý

Chỉ báo được tính ở Python engine (chính xác, nhất quán) và lưu vào DB; frontend chỉ hiển thị. Một số chỉ báo nhẹ có thể tính lại ở client cho tương tác.

### 6.2. Bảng `indicators` `[P1]`

Lưu giá trị chỉ báo theo (mã, ngày). Dạng long-format để dễ mở rộng.

| Field | Type | Note |
|---|---|---|
| symbol | text FK | |
| date | date | |
| indicator_code | text | `MA20`, `MA50`, `MA200`, `EMA12`, `EMA26`, `RSI14`, `MACD`, `MACD_SIGNAL`, `MACD_HIST`, `BB_UPPER`, `BB_LOWER`, `BB_MID`, `VOL_MA20`, `ATR14`... |
| value | numeric | |
| PK | (symbol, date, indicator_code) | |

### 6.3. Danh mục chỉ báo Phase 1

| Code | Tên | Tham số mặc định | Điều chỉnh cho VN |
|---|---|---|---|
| MA20/50/200 | Trung bình động đơn | 20/50/200 phiên | dùng adj_close |
| EMA12/26 | TB động lũy thừa | 12/26 | cho MACD |
| RSI14 | Sức mạnh tương đối | 14 | ngưỡng quá mua/bán điều chỉnh theo biến động VN (vd 75/30 thay vì 70/30 cho cổ tăng nóng) |
| MACD | Hội tụ/phân kỳ | 12,26,9 | |
| Bollinger Bands | Dải Bollinger | 20, 2σ | cảnh báo biên độ trần/sàn |
| Volume MA20 | KL trung bình | 20 | phát hiện "đột biến KL" (>2× TB) |
| ATR14 | Biên độ thực TB | 14 | dùng để đặt stop-loss động |

### 6.4. Đặc thù VN khi tính chỉ báo

- **Giá trần/sàn liên tiếp** (CE/FL streak) làm méo RSI/MACD → engine đánh dấu phiên CE/FL và có cờ cảnh báo "tín hiệu kém tin cậy khi mã đang trần/sàn".
- **Cổ phiếu thanh khoản thấp** (GTGD < ngưỡng) → gắn cờ `low_liquidity`, hạ độ tin cậy tín hiệu.
- **Phiên nghỉ lễ dài** → xử lý gap đúng, không tính nhầm.

### 6.5. UI

Tab "Chỉ báo" trong `/stocks/:symbol`: hiển thị giá trị chỉ báo hiện tại + diễn giải ("RSI 28 — vùng quá bán"), kèm bảng mini lịch sử. Biểu đồ chính dùng TradingView (đã có sẵn các chỉ báo này).

---

## 7. MODULE PHÂN TÍCH CƠ BẢN & BỘ LỌC CỔ PHIẾU `[P2]`

### 7.1. Bảng `fundamentals` `[P2]`

| Field | Type | Note |
|---|---|---|
| symbol | text FK | |
| period | text | `2026Q1`, `2025` (năm) |
| period_type | enum | `quarter` / `annual` |
| revenue, net_profit | numeric | doanh thu, LNST (tỷ đồng) |
| eps | numeric | |
| pe, pb, ps | numeric | định giá |
| roe, roa | numeric | % |
| debt_to_equity | numeric | |
| gross_margin, net_margin | numeric | % |
| revenue_growth_yoy, profit_growth_yoy | numeric | % tăng trưởng |
| market_cap | numeric | vốn hóa (tỷ đồng) |
| updated_at | timestamptz | |

### 7.2. Bộ lọc cổ phiếu (Screener) `[P2]`

Người dùng kết hợp điều kiện cơ bản + kỹ thuật để lọc:
- Cơ bản: P/E < X, ROE > Y, tăng trưởng LN > Z, vốn hóa trong khoảng...
- Kỹ thuật: RSI < 30, giá cắt lên MA50, KL đột biến...
- Lưu bộ lọc (`saved_screens`) để chạy lại.

### 7.3. Bảng `saved_screens` `[P2]`

| Field | Type | Note |
|---|---|---|
| id | uuid PK | |
| user_id | uuid FK | |
| name | text | |
| criteria_json | jsonb | điều kiện lọc |
| created_at | timestamptz | |

---

## 8. MODULE CHIẾN LƯỢC & TÍN HIỆU

### 8.1. Triết lý

**Chiến lược (strategy)** = tập luật sinh tín hiệu mua/bán. **Tín hiệu (signal)** = một sự kiện cụ thể (mua mã X giá Y ngày Z vì luật L). Mọi tín hiệu phải truy vết được về chiến lược + tham số + dữ liệu.

Có 2 loại chiến lược: **hệ thống** (do admin tạo, công khai, đã backtest) và **người dùng** (tự tạo, Phase 2).

### 8.2. Bảng `strategies` `[P1]`

| Field | Type | Note |
|---|---|---|
| id | uuid PK | |
| code | text UNIQUE | `MA_CROSS_50_200`, `RSI_OVERSOLD_BOUNCE`... |
| name | text | "Cắt vàng MA50/200" |
| description | text | mô tả luật bằng tiếng Việt |
| owner_type | enum | `system` / `user` |
| owner_user_id | uuid FK | nullable nếu system |
| config_json | jsonb | định nghĩa luật (chỉ báo, ngưỡng, điều kiện vào/ra) |
| layers | text[] | `['technical']` / `['technical','fundamental']` / `['ml']` |
| status | enum | `draft` / `backtesting` / `validated` / `live` / `retired` |
| is_public | boolean | hiển thị cho mọi user không |
| latest_backtest_id | uuid FK | kết quả backtest mới nhất |
| created_at, updated_at | timestamptz | |

**config_json ví dụ (MA cross):**
```jsonc
{
  "entry": { "rule": "cross_above", "fast": "MA50", "slow": "MA200" },
  "exit":  { "rule": "cross_below", "fast": "MA50", "slow": "MA200" },
  "filters": [
    { "field": "avg_value_20d", "op": ">=", "value": 5 },   // GTGD ≥ 5 tỷ
    { "field": "exchange", "op": "in", "value": ["HOSE","HNX"] }
  ],
  "risk": { "stop_loss_pct": 8, "target_pct": 20, "max_position_pct": 10 }
}
```

### 8.3. Bảng `signals` `[P1]`

| Field | Type | Note |
|---|---|---|
| id | uuid PK | |
| strategy_id | uuid FK | |
| symbol | text FK | |
| signal_type | enum | `buy` / `sell` / `take_profit` / `stop_loss` |
| generated_at | timestamptz | thời điểm sinh (sau phiên đóng cửa) |
| trigger_date | date | phiên dữ liệu sinh tín hiệu |
| price_at_signal | numeric | giá tại thời điểm tín hiệu |
| suggested_stop_loss | numeric | giá cắt lỗ gợi ý |
| suggested_target | numeric | giá chốt lời gợi ý |
| confidence | enum | `high` / `medium` / `low` (hạ nếu low_liquidity / đang trần-sàn) |
| rationale | text | diễn giải: "MA50 cắt lên MA200, RSI 55, KL tăng" |
| snapshot_json | jsonb | giá trị chỉ báo tại thời điểm sinh (audit) |
| status | enum | `active` / `expired` / `invalidated` |
| created_at | timestamptz | |

### 8.4. UI

- **`/signals`** — Bảng tín hiệu mới nhất: mã, loại (mua/bán badge), chiến lược, giá, stop/target, độ tin cậy, ngày. Lọc theo loại/chiến lược/độ tin cậy/ngành. Click → modal chi tiết + nút "Ghi vào sổ lệnh" (tạo trade_journal pre-fill).
- **`/strategies`** — Thư viện chiến lược: card mỗi chiến lược + kết quả backtest tóm tắt (return, Sharpe, max DD, win rate). Click → trang chi tiết + equity curve.

---

## 9. MODULE BACKTEST & KIỂM ĐỊNH ⭐ (trái tim kỹ thuật)

### 9.1. Yêu cầu bắt buộc của backtest engine

Mọi backtest PHẢI tính đủ:
- **Phí mua + phí bán + thuế bán 0.1%** (lấy theo `profiles.broker_fee_pct` hoặc mặc định).
- **Trượt giá (slippage)** theo thanh khoản (mô hình: % theo GTGD trung bình).
- **Cơ chế T+2**: không bán được CP trong 2 phiên sau mua.
- **Lô chẵn 100**, làm tròn khối lượng.
- **Vốn hữu hạn** + định cỡ vị thế theo cấu hình.
- **Không look-ahead bias**: tín hiệu ngày T chỉ dùng dữ liệu đến hết ngày T, vào lệnh giá mở cửa T+1.

### 9.2. Kiểm định chống overfitting (BẮT BUỘC)

- **Train/test split theo thời gian** — tối ưu trên quá khứ, kiểm trên giai đoạn chưa thấy.
- **Walk-forward analysis** — cửa sổ tối ưu trượt dần, kiểm trên cửa sổ kế tiếp.
- Cảnh báo khi kết quả "đẹp bất thường" (Sharpe quá cao, ít lệnh) → nghi overfit, hạ nhãn.

### 9.3. Bảng `backtest_results` `[P1]`

| Field | Type | Note |
|---|---|---|
| id | uuid PK | |
| strategy_id | uuid FK | |
| run_at | timestamptz | |
| period_from, period_to | date | khoảng backtest |
| universe | text | "VN30" / "HOSE GTGD≥5 tỷ"... |
| initial_capital | numeric | |
| total_return_pct | numeric | |
| cagr_pct | numeric | tăng trưởng kép năm |
| sharpe_ratio | numeric | |
| max_drawdown_pct | numeric | |
| win_rate_pct | numeric | |
| profit_factor | numeric | |
| total_trades | int | |
| avg_holding_days | numeric | |
| benchmark_return_pct | numeric | VN-Index cùng kỳ |
| alpha_vs_benchmark | numeric | vượt index sau phí |
| validation_method | enum | `train_test` / `walk_forward` / `in_sample_only` |
| is_overfit_warning | boolean | |
| equity_curve_json | jsonb | đường vốn để vẽ |
| trades_json | jsonb | danh sách lệnh mô phỏng (hoặc bảng riêng) |
| fees_config_json | jsonb | snapshot tham số phí/thuế/slippage đã dùng |
| created_at | timestamptz | |

### 9.4. Tiêu chí "đã kiểm chứng" (validated)

Chiến lược chỉ được gắn `status = validated` khi: qua walk-forward, `alpha_vs_benchmark > 0` sau phí, `max_drawdown` chấp nhận được, `total_trades` đủ lớn (vd ≥ 30), không cờ overfit.

### 9.5. UI

- **`/backtest`** — Chạy backtest: chọn chiến lược + universe + khoảng thời gian + vốn → chạy → xem kết quả.
- **Kết quả:** equity curve (so với VN-Index), bảng KPI (return/Sharpe/maxDD/win rate), bảng lệnh mô phỏng, phân phối lãi/lỗ, drawdown chart.

---

## 10. MODULE CẢNH BÁO

### 10.1. Triết lý

Người dùng đặt điều kiện → engine quét sau mỗi phiên (hoặc realtime Phase 2) → khi thỏa, tạo cảnh báo + gửi thông báo. Cảnh báo có thể gắn với một mã cụ thể hoặc một chiến lược (cảnh báo khi có tín hiệu mới).

### 10.2. Bảng `alert_rules` `[P1]`

| Field | Type | Note |
|---|---|---|
| id | uuid PK | |
| user_id | uuid FK | |
| name | text | "VNM về dưới 60" |
| scope | enum | `symbol` / `strategy` / `watchlist` |
| symbol | text FK | nullable nếu scope khác |
| strategy_id | uuid FK | nullable |
| condition_json | jsonb | điều kiện (xem schema) |
| channels | text[] | `['in_app','email']` (Phase 2: `zalo`,`push`) |
| is_active | boolean | |
| cooldown_hours | int | tránh spam, default 24 |
| last_triggered_at | timestamptz | |
| created_at | timestamptz | |

**condition_json ví dụ:**
```jsonc
// giá
{ "type": "price", "op": "<=", "value": 60 }
// chỉ báo
{ "type": "indicator", "indicator": "RSI14", "op": "<", "value": 30 }
// giao cắt
{ "type": "cross", "a": "MA50", "b": "MA200", "direction": "above" }
// đột biến khối lượng
{ "type": "volume_spike", "factor": 2, "vs": "VOL_MA20" }
// đa điều kiện (Phase 2)
{ "type": "all_of", "conditions": [ {...}, {...} ] }
```

### 10.3. Bảng `alerts_triggered` `[P1]`

| Field | Type | Note |
|---|---|---|
| id | uuid PK | |
| rule_id | uuid FK | |
| user_id | uuid FK | denormalized cho RLS nhanh |
| symbol | text | |
| triggered_at | timestamptz | |
| message | text | "RSI VNM = 28 (< 30) tại phiên 11/06" |
| context_json | jsonb | giá trị tại thời điểm kích hoạt |
| is_read | boolean | |
| linked_signal_id | uuid FK | nullable nếu cảnh báo từ tín hiệu |

### 10.4. UI

- **`/alerts`** — Tabs: Đang theo dõi (rules) / Lịch sử kích hoạt. Tạo rule qua form động theo `condition_json`.
- Chuông thông báo ở topbar + badge số chưa đọc. Email gửi qua Edge Function (Resend/SMTP).

---

## 11. MODULE SỔ LỆNH & MÔ PHỎNG GIAO DỊCH

### 11.1. Phân biệt 2 khái niệm

- **Sổ lệnh thật (`trade_journal`)** `[P1]` — ghi lại lệnh người dùng **đã thực sự đặt** tại CTCK của họ. Đây là đầu vào cho Module Báo cáo lệnh (Mục 12). App KHÔNG đặt lệnh hộ; người dùng tự nhập hoặc xác nhận từ tín hiệu.
- **Danh mục mô phỏng (`paper_portfolios` + `paper_trades`)** `[P2]` — giao dịch ảo bằng tiền giả để thử chiến lược trước khi dùng tiền thật. Logic tương tự nhưng tách biệt hoàn toàn.

### 11.2. Bảng `trade_journal` `[P1]` (lệnh thật của người dùng)

| Field | Type | Note |
|---|---|---|
| id | uuid PK | |
| user_id | uuid FK | |
| symbol | text FK | |
| source_signal_id | uuid FK | nullable — tín hiệu nào dẫn đến lệnh này (rất quan trọng để chấm điểm tín hiệu) |
| source_strategy_id | uuid FK | nullable |
| entry_type | enum | `signal_based` / `manual` (tự quyết, không theo tín hiệu) |
| **--- Vào lệnh ---** | | |
| entry_date | date | ngày mua |
| entry_price | numeric | giá mua thực |
| quantity | int | số CP |
| entry_fee | numeric | phí mua |
| planned_stop_loss | numeric | giá cắt lỗ DỰ ĐỊNH lúc vào (so với thực tế sau này) |
| planned_target | numeric | giá chốt lời dự định |
| entry_rationale | text | lý do vào lệnh (người dùng tự ghi) |
| conviction | int | mức độ tự tin 1–5 (cho phân tích tâm lý) |
| **--- Thoát lệnh ---** | | |
| exit_date | date | nullable nếu đang mở |
| exit_price | numeric | giá bán thực |
| exit_fee | numeric | phí bán |
| sell_tax | numeric | thuế bán 0.1% |
| exit_reason | enum | `hit_target` / `hit_stop` / `manual_discretion` / `signal_exit` / `panic` / `other` |
| **--- Trạng thái ---** | | |
| status | enum | `open` / `closed` |
| created_at, updated_at | timestamptz | |

### 11.3. Tính toán tự động (Postgres function khi status → closed)

```
holding_days        = exit_date - entry_date
gross_pnl           = (exit_price - entry_price) × quantity
total_fees          = entry_fee + exit_fee + sell_tax
net_pnl             = gross_pnl - total_fees
net_pnl_pct         = net_pnl / (entry_price × quantity + entry_fee)
vs_benchmark_pct    = net_pnl_pct - VNINDEX_return(entry_date, exit_date)
```

Lưu vào `trade_reports` (Mục 12). Lệnh `open` được định giá lại hằng ngày (unrealized P&L) bằng giá đóng cửa mới nhất.

### 11.4. Mô phỏng `[P2]`

`paper_portfolios` (user_id, name, cash_balance, initial_capital) + `paper_trades` (giống trade_journal nhưng ảo) + `paper_positions`. Backtest engine và logic P&L tái sử dụng.

---

## 12. MODULE BÁO CÁO LỆNH & PHÂN TÍCH SAU GIAO DỊCH ⭐⭐ (TÍNH NĂNG TRỌNG TÂM MỚI)

### 12.1. Mục đích & luồng

Đây là USP của app — biến mỗi giao dịch thành bài học và feed ngược để nâng cấp thuật toán.

```mermaid
flowchart LR
    S["1. Hệ thống phát tín hiệu MUA"] --> U["2. User mua thật → ghi sổ lệnh"]
    U --> X["3. User bán → ghi giá/ngày bán"]
    X --> R["4. Hệ thống tính lời/lỗ + so kế hoạch + so VN-Index"]
    R --> A["5. Sinh BÁO CÁO: điểm sai · cần khắc phục · điểm tốt cần duy trì · chấm điểm tín hiệu"]
    A --> I["6. Feed vào signal_performance + thống kê lỗi → cải tiến thuật toán"]
```

### 12.2. Bảng `trade_reports` `[P1]` (1-1 với trade_journal khi closed)

| Field | Type | Note |
|---|---|---|
| trade_id | uuid PK FK | |
| user_id | uuid FK | |
| **--- Kết quả ---** | | |
| net_pnl | numeric | lời/lỗ tuyệt đối (đã trừ phí/thuế) |
| net_pnl_pct | numeric | % lời/lỗ |
| outcome | enum | `win` / `loss` / `breakeven` |
| holding_days | int | |
| vs_benchmark_pct | numeric | so VN-Index cùng kỳ (alpha) |
| vs_plan_json | jsonb | so sánh thực tế vs kế hoạch (xem 12.3) |
| **--- Phân tích ---** | | |
| mistakes | text[] | tag lỗi (FK `mistake_catalog.code`) — xem 12.4 |
| strengths | text[] | tag điểm tốt (FK `strength_catalog.code`) |
| lessons_text | text | diễn giải bài học (rule-based + tùy chọn LLM) |
| signal_accuracy | enum | nullable — nếu signal_based: `accurate` / `partially` / `inaccurate` |
| discipline_score | int | 0–100 — mức tuân thủ kế hoạch (xem 12.5) |
| generated_at | timestamptz | |
| generation_method | enum | `rule_based` / `rule_plus_llm` |

### 12.3. So sánh "thực tế vs kế hoạch" (`vs_plan_json`)

Engine so chính xác hành vi thực với kế hoạch lúc vào lệnh:

```jsonc
{
  "stop_loss": {
    "planned": 58.0, "actual_exit": 55.2,
    "respected": false,            // đã thủng stop mà không cắt
    "extra_loss_pct": -4.8         // phần lỗ thêm do không cắt đúng
  },
  "target": {
    "planned": 72.0, "max_price_reached": 74.5, "actual_exit": 65.0,
    "left_on_table_pct": 12.5      // bán non, bỏ lỡ % lợi nhuận
  },
  "timing": {
    "entry_vs_signal_days": 2,     // vào trễ 2 phiên so tín hiệu → giá đã cao hơn
    "entry_slippage_pct": 1.8
  },
  "holding": {
    "planned_horizon": "swing", "actual_days": 3,
    "verdict": "sold_too_early"
  }
}
```

### 12.4. Bảng catalog lỗi & điểm tốt (lookup) `[P1]`

`mistake_catalog`:

| code | label_vi | mô tả phát hiện (rule) |
|---|---|---|
| `no_stop_loss` | Không đặt/không tuân thủ cắt lỗ | giá < planned_stop nhưng giữ tiếp |
| `cut_loss_late` | Cắt lỗ trễ | exit_price < planned_stop đáng kể |
| `sold_too_early` | Bán non | max_price_reached ≥ target nhưng bán sớm hơn nhiều |
| `held_too_long` | Giữ quá lâu | qua đỉnh rồi mới bán, lãi bốc hơi |
| `oversized_position` | Vị thế quá lớn | position_value > risk_per_trade cho phép |
| `chased_price` | Đua giá | vào lệnh trễ nhiều phiên, slippage cao |
| `fomo_entry` | Vào theo FOMO | mua khi RSI quá mua / đang trần |
| `ignored_signal` | Bỏ qua tín hiệu thoát | có sell signal nhưng không hành động |
| `revenge_trade` | Giao dịch trả thù | vào lệnh ngay sau 1 lệnh lỗ, conviction thấp |
| `against_trend` | Ngược xu hướng | mua khi giá dưới MA200 dài hạn |

`strength_catalog`:

| code | label_vi | rule |
|---|---|---|
| `respected_stop` | Tuân thủ cắt lỗ | cắt đúng/quanh planned_stop |
| `let_winner_run` | Để lãi chạy | giữ đến gần target, không bán non |
| `good_entry_timing` | Vào lệnh đúng thời điểm | vào sát tín hiệu, slippage thấp |
| `proper_sizing` | Định cỡ vị thế hợp lý | đúng % rủi ro |
| `beat_benchmark` | Vượt VN-Index | vs_benchmark_pct > 0 |
| `followed_plan` | Bám sát kế hoạch | discipline_score cao |
| `patient_entry` | Kiên nhẫn chờ điểm vào | không đua giá |

### 12.5. Discipline score (0–100) — quy tắc tính

```
score = 100
- 30 nếu vi phạm stop-loss (no_stop_loss / cut_loss_late)
- 20 nếu bán non đáng kể (left_on_table_pct > 15)
- 15 nếu oversized_position
- 15 nếu chased_price / fomo_entry
- 10 nếu held_too_long
- 10 nếu ignored_signal
→ clamp 0..100
```

### 12.6. Cách sinh báo cáo

**Phase 1 — rule-based (bắt buộc, tin cậy):** Postgres function / Edge Function chạy khi `trade_journal.status → closed`:
1. Tính P&L, so benchmark.
2. So `vs_plan_json`.
3. Quét rule → gắn `mistakes[]` và `strengths[]`.
4. Tính `discipline_score`.
5. Sinh `lessons_text` từ template (vd: "Bạn bán ở 65 trong khi mục tiêu 72 và giá chạm 74.5 — bán non bỏ lỡ 12.5%. Lần sau bám target hoặc dùng trailing stop.").
6. Nếu signal_based → cập nhật `signal_accuracy` → đẩy vào `signal_performance`.

**Phase 2 — rule + LLM (tùy chọn):** dùng LLM viết phần `lessons_text` mượt hơn, dựa trên dữ liệu rule-based (KHÔNG để LLM bịa số — chỉ diễn giải).

### 12.7. Báo cáo tổng hợp định kỳ `[P2]`

`trade_periodic_reports` (user_id, period, win_rate, avg_pnl_pct, total_pnl, best_trade, worst_trade, top_mistakes[], top_strengths[], avg_discipline_score, vs_benchmark). Hằng tuần/tháng tổng hợp hành vi → "Tháng này bạn lặp lỗi bán non 6/10 lệnh". Xuất PDF (Edge Function).

### 12.8. Liên kết với cải tiến thuật toán

`signal_performance` (xem Mục 14) gom kết quả thực tế của mọi lệnh signal_based → đánh giá chiến lược nào thật sự sinh lời khi đưa vào tay người dùng thật (khác với backtest lý thuyết). Đây là vòng phản hồi giúp app "tốt dần lên".

### 12.9. UI

- **`/journal`** — Sổ lệnh: list lệnh (mở/đóng), cột mã, vào/ra, P&L %, discipline. Lọc theo kết quả/chiến lược/khoảng thời gian.
- **`/journal/:id`** — Chi tiết lệnh + **Báo cáo lệnh**: thẻ kết quả (lời/lỗ, %, so VN-Index), bảng "Thực tế vs Kế hoạch", danh sách điểm sai (đỏ) & điểm tốt (xanh) dạng chip, discipline gauge, bài học, đánh giá độ chính xác tín hiệu nguồn.
- **Nút "Ghi nhận bán"** trên lệnh mở → nhập giá/ngày bán → tự sinh báo cáo ngay.

---

## 13. MODULE QUẢN TRỊ RỦI RO

### 13.1. Triết lý

Quản trị rủi ro quan trọng hơn bản thân chỉ báo. Mỗi tín hiệu và mỗi lệnh đều gắn khung rủi ro.

### 13.2. Định cỡ vị thế (position sizing)

Công thức gợi ý khối lượng dựa trên rủi ro mỗi lệnh:
```
risk_amount   = default_capital × risk_per_trade_pct      // vd 2% của 100tr = 2tr
risk_per_share = entry_price - stop_loss_price
suggested_qty = floor( risk_amount / risk_per_share / 100 ) × 100   // làm tròn lô 100
```
Hiển thị khi user tạo lệnh từ tín hiệu: "Với vốn 100tr, rủi ro 2%, stop ở 58 → nên mua tối đa 800 CP".

### 13.3. Giới hạn & cảnh báo

- Cảnh báo khi 1 vị thế > X% danh mục (tập trung quá mức).
- Cảnh báo drawdown danh mục vượt ngưỡng (vd -15%) → gợi ý dừng giao dịch, xem lại.
- Stop-loss động theo ATR (tùy chọn): `stop = entry - k × ATR14`.

### 13.4. Bảng `risk_settings` (gộp trong profiles hoặc riêng) `[P1]`

Đã có `default_capital`, `risk_per_trade_pct`, `broker_fee_pct` ở `profiles`. Phase 2 thêm `max_position_pct`, `max_portfolio_drawdown_pct`, `max_open_positions`.

---

## 14. MODULE VÒNG LẶP CẢI TIẾN THUẬT TOÁN

### 14.1. Triết lý

"Nâng cấp liên tục" được thể chế hóa thành quy trình, KHÔNG chỉnh tay cảm tính:

```
Giả thuyết chỉ báo/chiến lược mới
  → Backtest (đủ chi phí thực tế)
  → Walk-forward / out-of-sample
  → Nếu đạt → paper trading thời gian thực
  → Theo dõi hiệu suất tín hiệu thật (signal_performance) vs backtest
  → Đạt kỳ vọng → status=live; lệch → retired/sửa
  → Lặp lại
```

### 14.2. Bảng `signal_performance` `[P1]`

Theo dõi kết quả thực tế của từng tín hiệu (từ backtest + từ lệnh thật của người dùng, ẩn danh tổng hợp).

| Field | Type | Note |
|---|---|---|
| id | uuid PK | |
| signal_id | uuid FK | |
| strategy_id | uuid FK | denormalized |
| symbol | text | |
| evaluation_horizon_days | int | đánh giá sau N phiên (vd 5/10/20) |
| return_at_horizon_pct | numeric | lợi nhuận lý thuyết nếu theo tín hiệu |
| hit_target | boolean | có chạm target trước stop không |
| hit_stop | boolean | |
| real_user_outcome_pct | numeric | nullable — kết quả thực tế trung bình từ trade_journal signal_based (ẩn danh) |
| evaluated_at | timestamptz | |

### 14.3. Bảng `strategy_scorecard` (denormalized, refresh nightly) `[P2]`

| Field | Type | Note |
|---|---|---|
| strategy_id | uuid PK FK | |
| live_win_rate | numeric | từ signal_performance thực tế |
| live_avg_return | numeric | |
| backtest_vs_live_gap | numeric | chênh lệch backtest vs thực tế (cảnh báo overfit) |
| total_signals | int | |
| real_user_adoption | int | bao nhiêu lệnh thật dùng chiến lược này |
| rank | int | xếp hạng |
| updated_at | timestamptz | |

### 14.4. UI

- **`/strategies/leaderboard`** `[P2]` — Bảng xếp hạng chiến lược theo hiệu suất THỰC TẾ (không chỉ backtest), kèm cảnh báo "backtest đẹp nhưng thực tế kém" (gap lớn).

---

## 15. MODULE DASHBOARD & BÁO CÁO

### 15.1. `/` — Dashboard cá nhân

Widget:
- **Tổng quan danh mục:** tổng lời/lỗ thực hiện + chưa thực hiện, % vs VN-Index, số lệnh mở.
- **Tín hiệu mới hôm nay** (cho watchlist + toàn thị trường).
- **Cảnh báo chưa đọc.**
- **Discipline score trung bình** + top lỗi đang lặp (từ trade_reports).
- **Watchlist** với giá + %thay đổi.
- **Lệnh đang mở** + unrealized P&L + khoảng cách tới stop/target.

### 15.2. `/reports` `[P2]`

Báo cáo hiệu suất giao dịch cá nhân: equity curve thực tế, win rate theo thời gian, phân tích lỗi tích lũy, so sánh với VN-Index, hiệu suất theo chiến lược nguồn.

---

## 16. NGUỒN DỮ LIỆU & PIPELINE

### 16.1. Chốt nguồn: **vnstock** (Python)

Lý do chọn (tốt nhất + tiện nhất):
- Thư viện Python mã nguồn mở của VN, gói sẵn nhiều nguồn (VCI, TCBS, MSN) với 1 API thống nhất.
- Cấp đầy đủ: lịch sử OHLCV (điều chỉnh), giá intraday, dữ liệu cơ bản (BCTC, chỉ số), danh sách mã, thông tin DN, giao dịch khối ngoại.
- Miễn phí, cộng đồng lớn, cập nhật tốt.

**Lưu ý:** đây là nguồn không chính thức → bắt buộc cache, retry, kiểm tra chất lượng dữ liệu; có lớp trừu tượng `data_source` để dễ đổi nguồn (TCBS/SSI) nếu vnstock gián đoạn.

### 16.2. Pipeline ingestion (Python engine)

```
1. Khởi tạo: nạp toàn bộ symbols + lịch sử OHLCV (5–10 năm) → price_history
2. Hằng ngày 15h15: nạp giá EOD phiên mới → price_history (adjusted)
3. Tính corporate_actions → cập nhật adj_close
4. Theo quý: nạp fundamentals
5. Kiểm tra chất lượng: thiếu phiên? giá bất thường? KL âm? → log + cảnh báo admin
6. Sau khi giá xong → tính indicators → chạy strategies → signals → alerts → signal_performance
```

### 16.3. Lịch chạy

Dùng GitHub Actions cron (15h15 các ngày giao dịch) hoặc Supabase pg_cron gọi Edge Function kích hoạt job. Idempotent (chạy lại không nhân đôi dữ liệu — upsert theo PK).

---

## 17. QUY ƯỚC KỸ THUẬT CHUNG

- **Đơn vị giá:** thống nhất lưu giá theo **đồng** trong DB; hiển thị bảng giá theo nghìn đồng (quy ước VN) với ghi chú. Khối lượng theo cổ phiếu. Giá trị theo tỷ đồng ở UI.
- **Múi giờ:** lưu UTC, hiển thị Asia/Ho_Chi_Minh (GMT+7).
- **Upsert theo PK** cho mọi bảng dữ liệu thị trường (idempotent).
- **Tất cả tính toán chỉ báo/backtest dùng `adj_close`.**
- **Audit:** mọi tín hiệu lưu `snapshot_json`; mọi backtest lưu `fees_config_json`. Không hộp đen.
- **Index bắt buộc:** `price_history(symbol,date)`, `indicators(symbol,date,indicator_code)`, `signals(strategy_id,trigger_date)`, `trade_journal(user_id,status)`.
- **Search:** mã + tên công ty, hỗ trợ không dấu (`unaccent`).
- **Định dạng số tiền/%:** helper chung `formatVND`, `formatPct` (luôn có dấu, màu theo dấu).

---

## 18. DANH SÁCH ENUM & LOOKUP

| Enum | Giá trị |
|---|---|
| `profiles.role` | user, admin |
| `exchanges.code` | HOSE, HNX, UPCOM |
| `fundamentals.period_type` | quarter, annual |
| `strategies.owner_type` | system, user |
| `strategies.status` | draft, backtesting, validated, live, retired |
| `strategies.layers` | technical, fundamental, ml |
| `signals.signal_type` | buy, sell, take_profit, stop_loss |
| `signals.confidence` | high, medium, low |
| `signals.status` | active, expired, invalidated |
| `backtest.validation_method` | train_test, walk_forward, in_sample_only |
| `alert_rules.scope` | symbol, strategy, watchlist |
| `alert.channels` | in_app, email, zalo, push |
| `trade_journal.entry_type` | signal_based, manual |
| `trade_journal.exit_reason` | hit_target, hit_stop, manual_discretion, signal_exit, panic, other |
| `trade_journal.status` | open, closed |
| `trade_reports.outcome` | win, loss, breakeven |
| `trade_reports.signal_accuracy` | accurate, partially, inaccurate |
| `trade_reports.generation_method` | rule_based, rule_plus_llm |
| `corporate_actions.type` | cash_dividend, stock_dividend, stock_split, rights_issue |
| `mistake_catalog.code` | no_stop_loss, cut_loss_late, sold_too_early, held_too_long, oversized_position, chased_price, fomo_entry, ignored_signal, revenge_trade, against_trend |
| `strength_catalog.code` | respected_stop, let_winner_run, good_entry_timing, proper_sizing, beat_benchmark, followed_plan, patient_entry |

---

*Hết file 01-FUNCTIONAL-SPEC.md — đọc tiếp `02-LAYOUT-SPEC.md` để biết giao diện.*
