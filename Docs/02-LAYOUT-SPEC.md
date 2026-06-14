# CHỨNG KHOÁN VN — NỀN TẢNG TÍN HIỆU & PHÂN TÍCH — LAYOUT SPECIFICATION

> **Phiên bản:** 1.0 · **Ngày:** 11/06/2026
> **File này phụ thuộc:** `01-FUNCTIONAL-SPEC.md` (đọc trước để hiểu business rules)
> **Đối tượng đọc:** designer (Stitch/Figma) + frontend dev (React + Vite + Tailwind)

---

## MỤC LỤC

1. [Triết lý thiết kế](#1-triết-lý-thiết-kế)
2. [Design tokens & Palette](#2-design-tokens--palette)
3. [Typography](#3-typography)
4. [Spacing, Radius, Shadow](#4-spacing-radius-shadow)
5. [Iconography](#5-iconography)
6. [Component library](#6-component-library)
7. [Layout shell — Desktop & Mobile](#7-layout-shell)
8. [Trang Auth](#8-trang-auth)
9. [Dashboard](#9-dashboard)
10. [Bảng giá & Chi tiết cổ phiếu](#10-bảng-giá--chi-tiết-cổ-phiếu)
11. [Tín hiệu & Chiến lược](#11-tín-hiệu--chiến-lược)
12. [Backtest viewer](#12-backtest-viewer)
13. [Cảnh báo](#13-cảnh-báo)
14. [Sổ lệnh & Báo cáo lệnh](#14-sổ-lệnh--báo-cáo-lệnh) ⭐
15. [Screener](#15-screener)
16. [Responsive rules](#16-responsive-rules)
17. [Hướng dẫn dùng với Stitch](#17-hướng-dẫn-dùng-với-stitch)

---

## 1. TRIẾT LÝ THIẾT KẾ

### 1.1. Định hướng

**"Data-dense nhưng sạch · Trustworthy · Trading-grade"** — cảm giác như một terminal tài chính hiện đại (kiểu TradingView / Bloomberg nhẹ), nhưng tối giản, dễ đọc cho NĐT cá nhân. Số liệu là nhân vật chính.

### 1.2. 5 nguyên tắc xương sống

1. **Số liệu rõ ràng tuyệt đối.** Mọi con số dùng `tabular-nums`, căn phải, định dạng nhất quán. Giá/%/tiền không bao giờ mơ hồ về đơn vị.
2. **Màu giá theo quy ước sàn VN.** Xanh lá = tăng, đỏ = giảm, vàng = tham chiếu, tím = trần, xanh dương nhạt = sàn. Đây là ngoại lệ có chủ đích — NĐT VN đọc theo màu. (Lưu ý: ngược với quy ước phương Tây.)
3. **Hỗ trợ Dark mode** (mặc định dark cho màn hình theo dõi bảng giá lâu) + Light mode. Token hóa toàn bộ màu.
4. **Hierarchy bằng size + weight, accent xanh dương trung tính cho hành động.** Màu giá (xanh/đỏ) CHỈ dùng cho số liệu giá, không dùng cho nút bấm.
5. **Trạng thái rõ ràng:** loading skeleton, empty state, error state đầy đủ. Dữ liệu trễ → hiển thị nhãn "EOD · cập nhật 15h15" để không gây hiểu nhầm realtime.

### 1.3. Quy ước màu giá (CỰC KỲ QUAN TRỌNG)

| Trạng thái giá | Màu (light) | Màu (dark) |
|---|---|---|
| Tăng | `#16A34A` (xanh lá) | `#22C55E` |
| Giảm | `#DC2626` (đỏ) | `#EF4444` |
| Tham chiếu (đứng giá) | `#CA8A04` (vàng) | `#EAB308` |
| Trần (CE) | `#A855F7` (tím) | `#C084FC` |
| Sàn (FL) | `#06B6D4` (xanh cyan) | `#22D3EE` |

> Quy tắc: 5 màu này CHỈ dùng cho số giá/%/mũi tên. Mọi UI khác (nút, nav, badge thường) dùng palette trung tính + accent xanh dương.

---

## 2. DESIGN TOKENS & PALETTE

### 2.1. Accent (xanh dương — màu hành động, KHÔNG phải màu giá)

```
--blue-50:  #EFF5FF   --blue-100: #DBE8FE   --blue-200: #BFD5FE
--blue-300: #93B8FD   --blue-400: #6094FA   --blue-500: #2E6FF2  ← PRIMARY
--blue-600: #1D58D8   --blue-700: #1846AE   --blue-800: #183C8A
--blue-900: #18356F
```

Dùng: button primary, link, focus ring, active nav, tab active.

### 2.2. Neutrals — Light mode

```
--gray-0:   #FFFFFF   bg surface (card)
--gray-25:  #FAFBFC   bg page
--gray-50:  #F3F5F8   hover row
--gray-100: #E6E9EF   border default
--gray-200: #CDD3DD   border emphasis
--gray-300: #A6AEBC   divider strong
--gray-400: #6B7585   text-tertiary
--gray-500: #4B5563   text-secondary
--gray-600: #2C333F   text-primary
--gray-700: #1B212B   headings
--gray-900: #0C0F14   text mạnh
```

### 2.3. Neutrals — Dark mode (mặc định cho bảng giá)

```
--d-bg-page:    #0C0F14   nền trang
--d-bg-surface: #151A21   card
--d-bg-hover:   #1C232C   hover row
--d-border:     #232B36   border
--d-border-2:   #2F3947   border nhấn
--d-text-3:     #6B7585   tertiary
--d-text-2:     #97A1B0   secondary
--d-text-1:     #E4E8EE   primary
--d-text-0:     #F7F9FB   nhấn mạnh
```

### 2.4. Color usage matrix (rút gọn)

| Element | Light bg | Light text | Dark bg | Dark text |
|---|---|---|---|---|
| Page | `gray-25` | `gray-600` | `d-bg-page` | `d-text-1` |
| Card | `gray-0` + border `gray-100` | `gray-600` | `d-bg-surface` + border `d-border` | `d-text-1` |
| Primary button | `blue-500` | white | `blue-500` | white |
| Ghost button | transparent + border `gray-200` | `blue-600` | transparent + border `d-border-2` | `blue-300` |
| Input | `gray-0` border `gray-200` | `gray-600` | `d-bg-surface` border `d-border-2` | `d-text-1` |
| Active nav | `blue-50` + left border `blue-500` | `blue-700` | `blue-900/30` + left border `blue-500` | `blue-300` |
| Table header | `gray-25` | `gray-500` | `d-bg-page` | `d-text-3` |
| Badge default | `gray-50` border `gray-100` | `gray-600` | `d-bg-hover` | `d-text-2` |

---

## 3. TYPOGRAPHY

**Primary:** `Be Vietnam Pro` (dấu VN tốt) · **Fallback:** `Inter, ui-sans-serif, system-ui`.
**Mono cho số bảng giá (tùy chọn):** `JetBrains Mono` / `ui-monospace` để số thẳng cột.

Weights: 400, 500, 600. Không dùng 700/800.

| Token | Size | Line | Weight | Dùng cho |
|---|---|---|---|---|
| `text-display` | 30px | 38px | 600 | KPI lớn / giá hiện tại trang chi tiết |
| `text-h1` | 24px | 32px | 600 | Page title |
| `text-h2` | 20px | 28px | 600 | Section / card title |
| `text-h3` | 16px | 24px | 600 | Modal / sub-section |
| `text-body` | 14px | 20px | 400 | Body, table cell |
| `text-body-md` | 14px | 20px | 500 | Button, emphasis nhẹ |
| `text-caption` | 13px | 18px | 500 | Label form |
| `text-tiny` | 12px | 16px | 400 | Meta, timestamp |
| `num-lg` | 20px | — | 600 | Số giá lớn, `tabular-nums` |
| `num-base` | 14px | — | 500 | Số trong bảng, `tabular-nums` |

**Quy ước:**
- Số tiền VND: `1.250.000 ₫`. Số lớn rút gọn: `1,25 tỷ`, `12,5 tr` (không M/B).
- Giá CP bảng giá: `25.50` (nghìn đồng) + nhãn đơn vị ở header cột.
- % luôn có dấu: `+2,35%` / `-1,80%`, màu theo dấu.
- Title kiểu câu: "Sổ lệnh của tôi" không "Sổ Lệnh Của Tôi".

---

## 4. SPACING, RADIUS, SHADOW

```
space: 4 / 8 / 12 / 16 / 20 / 24 / 32 / 48 px
radius: sm 4 · md 6 · base 8 · lg 10 · xl 14 · full 9999
shadow-xs: 0 1px 2px rgba(12,15,20,.04)
shadow-sm: 0 2px 6px -1px rgba(12,15,20,.08)
shadow-md: 0 8px 24px -4px rgba(12,15,20,.12)
```
Card: border 1px, không shadow (light) / border `d-border` (dark). Shadow chỉ cho modal/dropdown/popover.

Padding card: 20px desktop, 16px mobile. Bảng giá dày đặc: padding cell 8–12px.

---

## 5. ICONOGRAPHY

**Library:** `lucide-react`, stroke-width 1.5.

| Concept | Icon |
|---|---|
| Dashboard | `LayoutDashboard` |
| Bảng giá / Thị trường | `CandlestickChart` |
| Cổ phiếu | `TrendingUp` |
| Tín hiệu | `Zap` / `Radar` |
| Chiến lược | `GitBranch` |
| Backtest | `History` / `FlaskConical` |
| Cảnh báo | `BellRing` |
| Sổ lệnh | `BookOpenCheck` |
| Báo cáo lệnh | `ClipboardCheck` |
| Screener / Bộ lọc | `Filter` / `SlidersHorizontal` |
| Watchlist | `Star` |
| Danh mục | `Briefcase` |
| Lời/lãi | `ArrowUpRight` |
| Lỗ | `ArrowDownRight` |
| Quản trị rủi ro | `ShieldCheck` |
| Discipline | `Target` |
| Quá mua/bán | `Gauge` |
| Khối ngoại | `Globe` |
| Cài đặt | `Settings` · Đăng xuất `LogOut` · Tìm `Search` · Thông báo `Bell` |
| Điểm tốt | `CheckCircle2` (xanh) · Điểm sai `AlertTriangle` (cam) |

---

## 6. COMPONENT LIBRARY

Dựa trên **shadcn/ui** + custom màu, hỗ trợ dark mode qua CSS variables.

### 6.1. Button
Variants: `primary` / `ghost` / `outline` / `text` / `icon`. Sizes: sm 32 / md 40 / lg 48 (mobile). Primary `blue-500`→hover `blue-600`. Touch target ≥44px mobile.

### 6.2. PriceTag (component đặc thù) ⭐
Hiển thị giá + %thay đổi với màu theo quy ước VN.
```
[ 25.50  ▲ +2,35% ]   ← xanh lá nếu tăng
[ 24.10  ▼ -1,80% ]   ← đỏ nếu giảm
[ 24.50  CE ]          ← tím nếu trần
```
Props: `price`, `change`, `changePct`, `status (up/down/ref/ceil/floor)`. Mũi tên + màu + tabular-nums.

### 6.3. Input / Select / Combobox
Combobox tìm mã CK: gõ `vnm` hoặc `sua` → match VNM (search có dấu/không dấu + theo tên công ty). Height 40 (48 mobile), focus ring `blue-100` 4px.

### 6.4. Badge
- Tín hiệu MUA: `bg-green-50 text-green-700 border-green-100` + icon `ArrowUpRight`.
- Tín hiệu BÁN: `bg-red-50 text-red-700`.
- Độ tin cậy: High/Medium/Low (chấm tròn + label, không tô nền đậm).
- Status chiến lược: validated/live/draft (badge trung tính + icon).

### 6.5. Card / KpiCard
KpiCard: label nhỏ + số lớn (`num-lg`/`text-display`) + delta (% có màu). Variant `KpiSparkline` thêm mini chart 20 phiên.

### 6.6. Table (DataTable)
Header sticky, bg `gray-25`/`d-bg-page`, 13px. Row 48px, hover. Cột số căn phải tabular-nums. Cột giá dùng PriceTag. Sort + filter + pagination. Mobile → card list. Variant `dense` (40px) cho bảng giá.

### 6.7. Chart components
- **TradingViewWidget** — wrapper nhúng Advanced Chart (iframe/script), props `tvSymbol`, `theme` (sync dark/light), `interval`. Dùng ở trang chi tiết CP.
- **EquityCurveChart** (Recharts/Chart.js) — đường vốn backtest vs VN-Index.
- **DrawdownChart**, **PnlDistributionChart**, **GaugeChart** (discipline/RSI), **MiniSparkline**.

### 6.8. SignalCard
Card 1 tín hiệu: mã + tên + badge loại + giá + stop/target + độ tin cậy + rationale ngắn + nút "Ghi vào sổ lệnh".

### 6.9. TradeReportCard ⭐ (đặc thù)
Hiển thị báo cáo sau lệnh:
- Header: kết quả lời/lỗ (số lớn có màu) + % + so VN-Index.
- Bảng "Thực tế vs Kế hoạch" (stop/target/timing).
- 2 cột chip: "Điểm sai" (cam, icon `AlertTriangle`) · "Điểm tốt" (xanh, icon `CheckCircle2`).
- Gauge `discipline_score` 0–100.
- Khối "Bài học" (text) + đánh giá độ chính xác tín hiệu nguồn.

### 6.10. Khác
Modal/Dialog (480/640/800), Bottom Sheet (mobile), Toast (icon-based, không tô nền màu), Tabs (underline), Stepper (wizard backtest/tạo lệnh), Skeleton, EmptyState, DateRangePicker, Switch (toggle dark mode), Tooltip, DropdownMenu.

---

## 7. LAYOUT SHELL

### 7.1. Desktop (≥1024px)

```
+-----------------------------------------------------------+
| TopBar 56px (sticky): logo · Search(Ctrl+K) · [⚙dark] 🔔 avatar |
+--------+--------------------------------------------------+
| Side   |                                                  |
| 240px  |   Main (max-w-screen-2xl mx-auto px-6 py-5)      |
| fixed  |                                                  |
+--------+--------------------------------------------------+
```

**Sidebar nav:**
- Trang chủ (`LayoutDashboard`)
- Bảng giá (`CandlestickChart`)
- Tín hiệu (`Zap`)
- Chiến lược (`GitBranch`)
- Backtest (`FlaskConical`)
- Cảnh báo (`BellRing`)
- Sổ lệnh (`BookOpenCheck`)
- Screener (`SlidersHorizontal`) — P2
- Watchlist (`Star`)
- Báo cáo (`ClipboardCheck`) — P2
- ─── divider ───
- Quản trị (`Shield`) — chỉ admin

Active item: bg `blue-50`/`blue-900/30`, border-left 3px `blue-500`. Toggle collapse (78px icon-only), lưu localStorage. Toggle Dark/Light ở topbar, lưu localStorage.

### 7.2. Mobile (<768px)

TopBar 56px + Bottom Nav 64px (5 tab: Trang chủ · Bảng giá · Tín hiệu · Sổ lệnh · Thêm) + FAB `Plus` (Ghi lệnh nhanh / Tạo cảnh báo). Bảng → card list.

---

## 8. TRANG AUTH

`/login`: card center max-w-md, logo, email + password, "Đăng nhập Google" (outline), link quên mật khẩu. `/register`: thêm checkbox **"Tôi hiểu app là công cụ phân tích, không phải lời khuyên đầu tư"** (bắt buộc tick → lưu `accepted_disclaimer_at`). Background gradient nhẹ `gray-25`→`blue-50` (light) / `d-bg-page` (dark).

---

## 9. DASHBOARD `/`

Grid 12 cột, gap 20px.

```
+--------+--------+--------+--------+
| Lãi/lỗ | vs VN- | Lệnh   | Disc.  |   ← 4 KPI col-3
| thực   | Index  | mở: 3  | score  |
| +5,2tr | +3,1%  |        | 78/100 |
+--------+--------+--------+--------+
| Tín hiệu mới hôm nay (col-8)      | Cảnh báo chưa đọc (col-4) |
| [SignalCard list]                | [list alert]              |
+----------------------------------+---------------------------+
| Lệnh đang mở + unrealized (col-8)| Watchlist (col-4)         |
| mã·giá vốn·giá hiện·P&L·→stop    | mã · PriceTag             |
+----------------------------------+---------------------------+
| Top lỗi đang lặp (col-6)         | Equity curve cá nhân(col-6)|
| "Bán non 6/10 lệnh" ...          | vs VN-Index                |
+----------------------------------+---------------------------+
```

Banner nhỏ trên cùng nếu có: "Dữ liệu EOD · cập nhật 15h15 hôm nay". Disclaimer ở footer.

---

## 10. BẢNG GIÁ & CHI TIẾT CỔ PHIẾU

### 10.1. `/market` — Bảng giá (mặc định dark)

```
+-----------------------------------------------------------+
| H1 Bảng giá        [HOSE][HNX][UPCOM][VN30]  🔍 [⚙ cột]   |
+-----------------------------------------------------------+
| Mã  | TC  | Trần | Sàn | Giá  | +/-%   | KL    | GTGD | NN |
+-----------------------------------------------------------+
| VNM | 60.0| 64.2 | 55.8| 61.5 | ▲+2,5% | 1,2tr | 73tỷ | + |
| HPG | 27.0| 28.9 | 25.1| 26.4 | ▼-2,2% | 8,5tr |224tỷ | - |
| ...                                                       |
+-----------------------------------------------------------+
```
- Số giá dùng PriceTag (màu quy ước VN). Cột căn phải, tabular-nums.
- Quick filter sàn/nhóm chỉ số (pill). Tùy chỉnh cột. Sort. Tìm Ctrl+K.
- Row click → `/stocks/:symbol`. Sao (watchlist) hover.
- Mobile: card list gọn (mã · giá · %).

### 10.2. `/stocks/:symbol` — Chi tiết

```
+-----------------------------------------------------------+
| ← VNM · CTCP Sữa Việt Nam · HOSE        [★ Theo dõi] [🔔] |
| 61.50  ▲ +1.50 (+2,5%)   TC 60.0 · Trần 64.2 · Sàn 55.8   |
| KL 1,2tr · GTGD 73 tỷ · Vốn hóa 128 ngtỷ · NN mua ròng +  |
+-----------------------------------------------------------+
| Tabs: Biểu đồ | Chỉ báo | Cơ bản | Tín hiệu | Khối ngoại  |
+-----------------------------------------------------------+
| Tab Biểu đồ: [ TradingView Advanced Chart HOSE:VNM ]      |
|              (theme sync dark/light, full-width ~520px)   |
+-----------------------------------------------------------+
```

- **Tab Chỉ báo:** thẻ giá trị hiện tại (MA20/50/200, RSI, MACD, BB) + diễn giải ("RSI 28 — quá bán") + cờ cảnh báo nếu đang trần/sàn/thanh khoản thấp.
- **Tab Cơ bản** (P2): P/E, P/B, ROE, tăng trưởng (bảng + mini chart theo quý).
- **Tab Tín hiệu:** lịch sử tín hiệu của mã này + kết quả (signal_performance).
- **Tab Khối ngoại** (P2): mua/bán ròng, room.

---

## 11. TÍN HIỆU & CHIẾN LƯỢC

### 11.1. `/signals`

```
+-----------------------------------------------------------+
| H1 Tín hiệu       [Tất cả][Mua][Bán]  Lọc: chiến lược ▼   |
| ⚠ Tín hiệu là gợi ý phân tích, không phải khuyến nghị.    |
+-----------------------------------------------------------+
| ┌───────────────────────────────────────────────────────┐|
| │ [MUA] HPG · 26.4         Chiến lược: Cắt vàng MA50/200 ││
| │ Stop 24.3 · Target 31.0 · Độ tin cậy: Cao             ││
| │ "MA50 cắt lên MA200, RSI 55, KL +120% TB"             ││
| │                              [Chi tiết] [Ghi vào sổ →]││
| └───────────────────────────────────────────────────────┘|
| ... (SignalCard list)                                     |
+-----------------------------------------------------------+
```
"Ghi vào sổ" → mở form tạo lệnh pre-fill (mã, giá, stop, target, gợi ý khối lượng theo position sizing).

### 11.2. `/strategies` & `/strategies/:id`

List card chiến lược: tên + layers badge + KPI backtest (Return / Sharpe / MaxDD / Win%) + status. Detail: mô tả luật, equity curve, bảng lệnh backtest, và (P2) hiệu suất THỰC TẾ + cảnh báo gap backtest-vs-live. `/strategies/leaderboard` (P2): bảng xếp hạng theo hiệu suất thực tế.

---

## 12. BACKTEST VIEWER `/backtest`

```
+-----------------------------------------------------------+
| H1 Backtest                                               |
| Chiến lược [▼]  Universe [VN30 ▼]  Từ [01/2020] Đến[06/26]|
| Vốn [100.000.000]  Phí [0,15%]   [▶ Chạy backtest]        |
+-----------------------------------------------------------+
| KPI: Return +84% · CAGR 12,3% · Sharpe 1,15 · MaxDD -18%  |
|      Win 54% · PF 1,8 · 142 lệnh · α vs VNI +22% ✓        |
| ⚠ Kiểm định: Walk-forward ✓  (không cảnh báo overfit)     |
+-----------------------------------------------------------+
| [ Equity curve: chiến lược vs VN-Index ]                  |
+-----------------------------------------------------------+
| [ Drawdown chart ]      [ Phân phối lãi/lỗ ]              |
+-----------------------------------------------------------+
| Bảng lệnh mô phỏng: mã·vào·ra·ngày giữ·P&L%               |
+-----------------------------------------------------------+
```
Nếu `is_overfit_warning` → banner cam "Kết quả đẹp bất thường / ít lệnh — cẩn trọng, có thể overfit".

---

## 13. CẢNH BÁO `/alerts`

Tabs: **Đang theo dõi** (rules) / **Lịch sử**. Tạo rule: form động theo loại điều kiện (giá / chỉ báo / giao cắt / đột biến KL / tín hiệu chiến lược) → chọn kênh (in-app/email) → cooldown. Lịch sử: list `alerts_triggered` (mã · điều kiện · thời điểm · đã đọc). Chuông topbar + badge.

---

## 14. SỔ LỆNH & BÁO CÁO LỆNH ⭐ (màn hình đặc trưng của app)

### 14.1. `/journal` — Danh sách lệnh

```
+-----------------------------------------------------------+
| H1 Sổ lệnh         [Tất cả][Đang mở][Đã đóng]  [+ Ghi lệnh]|
+-----------------------------------------------------------+
| Mã  | Vào      | Ra       | Giữ | P&L      | Disc | NgnNhân|
+-----------------------------------------------------------+
| HPG | 26.4 02/6| 31.0 09/6| 7p  | ▲+15,2%  | 88   | Tín hiệu|
| VNM | 61.5 03/6| —  (mở)  | 5p  | ▼-2,1%*  | —    | Tự quyết|
| SSI | 32.0 20/5| 29.8 28/5| 8p  | ▼-7,5%   | 45   | Tín hiệu|
+-----------------------------------------------------------+
   * unrealized. Click row → /journal/:id
```
Lọc theo kết quả (lời/lỗ), chiến lược nguồn, khoảng thời gian. Mobile: card list.

### 14.2. `/journal/new` & "Ghi nhận bán"

**Ghi lệnh (vào):** mã (combobox) · ngày vào · giá vào · khối lượng (kèm gợi ý position sizing) · stop dự định · target dự định · lý do vào · mức tự tin 1–5 · (nếu từ tín hiệu: link sẵn). 
**Ghi nhận bán (thoát):** ngày bán · giá bán · lý do thoát (enum). Lưu → tự sinh báo cáo, chuyển sang `/journal/:id`.

### 14.3. `/journal/:id` — Chi tiết lệnh + BÁO CÁO LỆNH ⭐

```
+-----------------------------------------------------------+
| ← HPG · Mua 02/06 → Bán 09/06 · 7 phiên                   |
+-----------------------------------------------------------+
| ┌─── KẾT QUẢ ─────────────────────────────────────────┐  |
| │   + 2.280.000 ₫     +15,2%      vs VN-Index: +11,4%  │  |  ← số lớn, xanh
| │   (đã trừ phí 34.200₫ + thuế bán 13.200₫)            │  |
| └─────────────────────────────────────────────────────┘  |
|                                                           |
| ┌─── THỰC TẾ vs KẾ HOẠCH ─────────────────────────────┐  |
| │            Kế hoạch    Thực tế    Nhận xét            │  |
| │ Cắt lỗ     24.3        —          Không chạm ✓        │  |
| │ Mục tiêu   31.0        Bán 31.0   Đạt target ✓        │  |
| │ Đỉnh đạt   —           31.4       Sát đỉnh ✓          │  |
| │ Vào lệnh   tín hiệu 02/6  Vào 02/6  Đúng thời điểm ✓  │  |
| └─────────────────────────────────────────────────────┘  |
|                                                           |
| ┌── Điểm tốt (giữ) ──────┐  ┌── Điểm sai (sửa) ───────┐  |
| │ ✓ Tuân thủ kế hoạch    │  │ (không có lỗi đáng kể)   │  |
| │ ✓ Để lãi chạy          │  │                          │  |
| │ ✓ Vào đúng thời điểm   │  │                          │  |
| │ ✓ Vượt VN-Index        │  │                          │  |
| └────────────────────────┘  └──────────────────────────┘  |
|                                                           |
| Discipline: [████████░░] 88/100                           |
|                                                           |
| Bài học: "Lệnh kỷ luật tốt — bám đúng target, để lãi      |
| chạy đến gần đỉnh. Tín hiệu 'Cắt vàng MA50/200' chính xác.|
| Duy trì cách vào lệnh sát tín hiệu này."                  |
|                                                           |
| Tín hiệu nguồn: Cắt vàng MA50/200 · Độ chính xác: Chính xác|
+-----------------------------------------------------------+
```

Ví dụ lệnh LỖ (để minh họa phần "điểm sai"):
```
| ┌── Điểm sai (sửa) ──────────────────────────────────┐  |
| │ ⚠ Cắt lỗ trễ — thủng stop 32.0 nhưng bán ở 29.8     │  |
| │   (lỗ thêm 6,9%)                                     │  |
| │ ⚠ Vị thế quá lớn — 25% danh mục (khuyến nghị ≤10%)   │  |
| └─────────────────────────────────────────────────────┘  |
| Bài học: "Bạn không cắt lỗ đúng kế hoạch, biến lỗ nhỏ     |
| thành lỗ lớn. Lần sau đặt lệnh stop ngay khi vào, và      |
| giảm cỡ vị thế xuống ≤10% vốn."                           |
```

Mọi chip điểm tốt = xanh + `CheckCircle2`; điểm sai = cam + `AlertTriangle`. Nút "Xuất PDF báo cáo" (P2).

### 14.4. `/reports` (P2) — Báo cáo tổng hợp

Equity curve thực tế vs VN-Index, win rate theo thời gian, **top lỗi lặp lại** (bar), **top điểm mạnh**, discipline trung bình, hiệu suất theo chiến lược nguồn. Xuất PDF định kỳ.

---

## 15. SCREENER `/screener` (P2)

Panel điều kiện trái (cơ bản: P/E, ROE, vốn hóa... + kỹ thuật: RSI, giao cắt MA, đột biến KL) → bảng kết quả phải. Lưu bộ lọc (`saved_screens`). Nút "Tạo cảnh báo từ bộ lọc này".

---

## 16. RESPONSIVE RULES

| Breakpoint | Layout |
|---|---|
| ≥1280px | Sidebar 240px + nội dung rộng, bảng giá đầy cột |
| 1024–1280 | Sidebar 240px, grid co lại |
| 768–1024 | Sidebar collapsed 78px, bảng ẩn bớt cột phụ |
| <768px | Bottom nav + FAB, bảng → card list, biểu đồ full-width, báo cáo lệnh xếp dọc 1 cột |

Touch target ≥44px. Bảng giá mobile: chỉ mã · giá · %. TradingView widget responsive.

---

## 17. HƯỚNG DẪN DÙNG VỚI STITCH

- Sinh mockup theo thứ tự ưu tiên: `/market` → `/stocks/:symbol` → `/signals` → `/journal/:id` (báo cáo lệnh) → `/dashboard` → `/backtest`.
- Nhấn mạnh: **dark mode mặc định**, màu giá theo quy ước VN (xanh tăng/đỏ giảm), số `tabular-nums` căn phải.
- Component đặc thù cần ưu tiên: `PriceTag`, `SignalCard`, `TradeReportCard`, `TradingViewWidget`, `EquityCurveChart`.
- Luôn kèm disclaimer ở footer + banner trang tín hiệu.
- Font Be Vietnam Pro, accent xanh dương `#2E6FF2` (KHÔNG dùng xanh/đỏ cho nút — chỉ cho số giá).

---

*Hết file 02-LAYOUT-SPEC.md — dùng cùng `01-FUNCTIONAL-SPEC.md` để Antigravity sinh DB + UI.*
