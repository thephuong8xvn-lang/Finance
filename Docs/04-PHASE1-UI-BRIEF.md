# PHASE 1 — UI BUILD BRIEF CHO ANTIGRAVITY (dựng React UI, đấu nối DB)

> **Tiền đề:** DB Phase 1 đã xong (Step 1.1–1.9). File này điều khiển Antigravity dựng frontend React đấu nối Supabase.
> **Cách dùng:** đưa `01-FUNCTIONAL-SPEC.md` + `02-LAYOUT-SPEC.md` + file này vào context. Dùng mockup Stitch (nếu có) làm tham chiếu hình ảnh. Ra lệnh từng màn theo thứ tự mục 2, verify xong mới sang màn kế.

---

## 0. MỤC TIÊU

Dựng UI Phase 1 chạy thật trên DB đã có: đăng nhập → xem bảng giá → chi tiết CP (TradingView) → tín hiệu → backtest → cảnh báo → **sổ lệnh + báo cáo lệnh**. Ưu tiên đấu nối dữ liệu thật, không mock.

---

## 1. SETUP STACK (Step 2.0)

- Vite + React + **TypeScript** + TailwindCSS.
- `@supabase/supabase-js` (client dùng `anon key`, biến môi trường `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`).
- `react-router-dom` (routing).
- **shadcn/ui** (component base) + `lucide-react` (icon).
- `recharts` (equity curve, drawdown, phân phối P&L) HOẶC Chart.js — chọn 1, nhất quán.
- **Dark mode** qua CSS variables + class `dark` (toggle lưu localStorage). Dark là mặc định.
- TradingView Advanced Chart nhúng qua script widget.
- Cấu hình design tokens từ `02-LAYOUT-SPEC.md` vào `tailwind.config` (màu accent `#2E6FF2`, neutrals, font Be Vietnam Pro) + 5 màu giá VN làm token riêng.
- **Verify:** app chạy `npm run dev`, kết nối Supabase OK, toggle dark/light hoạt động.

---

## 2. THỨ TỰ DỰNG MÀN HÌNH (vertical slice, verify từng màn)

### Step 2.1 — App shell + Auth
- Layout shell (§7 layout-spec): TopBar (logo, search Ctrl+K, toggle dark, chuông, avatar) + Sidebar nav + Bottom nav (mobile).
- `/login`, `/register` (checkbox disclaimer bắt buộc → lưu `accepted_disclaimer_at`), Google OAuth, `/forgot-password`.
- Route bảo vệ: chưa đăng nhập → redirect `/login`. Đọc session từ supabase-js.
- Disclaimer ở footer mọi trang.
- **Verify:** đăng nhập/đăng xuất chạy; route protected hoạt động; dark mode đẹp.

### Step 2.2 — Component nền tảng (đặc thù) ⭐
Dựng trước, tái dùng khắp nơi:
- **`PriceTag`** — giá + %thay đổi, màu theo quy ước VN (xanh tăng/đỏ giảm/vàng TC/tím trần/cyan sàn), mũi tên, tabular-nums.
- **`DataTable`** — header sticky, số căn phải, sort/filter/pagination, responsive → card list mobile.
- **`KpiCard`**, **`SignalCard`**, **`Badge`** (mua/bán/độ tin cậy/status), **`EmptyState`**, **`Skeleton`**.
- **`formatVND`, `formatPct`, `formatPrice`** helpers (đơn vị nhất quán).
- **Verify:** Storybook hoặc 1 trang demo hiển thị các component đúng màu light/dark.

### Step 2.3 — `/market` Bảng giá
- Query `symbols` + giá mới nhất từ `price_history` (+ %thay đổi so phiên trước).
- DataTable: Mã · TC · Trần · Sàn · Giá (PriceTag) · +/-% · KL · GTGD. Quick filter sàn/VN30. Search Ctrl+K (combobox mã, có/không dấu).
- Banner "Dữ liệu EOD · cập nhật 15h15". Row click → `/stocks/:symbol`. Sao watchlist.
- **Verify:** bảng hiển thị dữ liệu thật, màu giá đúng, sort/search chạy.

### Step 2.4 — `/stocks/:symbol` Chi tiết CP
- Header giá lớn + TC/trần/sàn/KL/GTGD/vốn hóa.
- Tab **Biểu đồ**: `TradingViewWidget` (dùng `symbols.tv_symbol`, theme sync dark/light).
- Tab **Chỉ báo**: đọc `indicators` mới nhất + diễn giải ("RSI 28 — quá bán") + cờ trần/sàn/thanh khoản thấp.
- Tab **Tín hiệu**: lịch sử `signals` của mã.
- **Verify:** TradingView render đúng mã; chỉ báo khớp DB.

### Step 2.5 — `/signals` Tín hiệu
- List `SignalCard` từ `signals` (join strategy). Lọc loại/chiến lược/độ tin cậy. Banner disclaimer.
- Nút **"Ghi vào sổ lệnh"** → mở form `/journal/new` pre-fill (mã, giá, stop, target, gợi ý khối lượng theo position sizing dùng `profiles.default_capital` + `risk_per_trade_pct`).
- **Verify:** tín hiệu hiển thị, nút ghi sổ pre-fill đúng.

### Step 2.6 — `/backtest` Backtest viewer
- Form chọn chiến lược/universe/khoảng/vốn → gọi backtest (đọc `backtest_results` mới nhất hoặc kích job).
- KPI cards + **`EquityCurveChart`** (vs VN-Index) + drawdown + phân phối P&L + bảng lệnh mô phỏng.
- Banner cam nếu `is_overfit_warning`.
- **Verify:** kết quả backtest hiển thị đầy đủ, equity curve có cả đường VN-Index.

### Step 2.7 — `/alerts` Cảnh báo
- Tabs Đang theo dõi (`alert_rules`) / Lịch sử (`alerts_triggered`). Form tạo rule động theo loại điều kiện.
- Chuông topbar + badge chưa đọc.
- **Verify:** tạo/sửa/xóa rule; lịch sử hiển thị; badge cập nhật.

### Step 2.8 — `/watchlist`
- List mã đã theo dõi + PriceTag + tín hiệu mới nếu có. Thêm/xóa từ `/market` và `/stocks/:symbol`.
- **Verify:** thêm/xóa watchlist đồng bộ, RLS đúng (chỉ thấy của mình).

### Step 2.9 — Sổ lệnh + Báo cáo lệnh ⭐⭐ (màn đặc trưng)
- `/journal` — DataTable lệnh (mã · vào · ra · giữ · P&L% màu · discipline · nguồn). Lọc kết quả/chiến lược/thời gian.
- `/journal/new` — form ghi lệnh (vào): mã, ngày, giá, KL (+gợi ý sizing), stop/target dự định, lý do, conviction 1–5. "Ghi nhận bán": ngày/giá/lý do thoát → set status closed → DB trigger sinh báo cáo.
- `/journal/:id` — **`TradeReportCard`**: thẻ kết quả (P&L số lớn có màu, %, vs VN-Index), bảng "Thực tế vs Kế hoạch" (`vs_plan_json`), 2 cột chip Điểm tốt (xanh)/Điểm sai (cam), gauge `discipline_score`, bài học (`lessons_text`), đánh giá độ chính xác tín hiệu nguồn.
- **Verify:** ghi 1 lệnh → ghi nhận bán → báo cáo hiển thị đúng số liệu DB; lệnh lỗ hiện đúng điểm sai.

### Step 2.10 — `/` Dashboard
- KPI (lãi/lỗ thực hiện, vs VN-Index, lệnh mở, discipline TB) + tín hiệu mới + cảnh báo chưa đọc + lệnh đang mở (unrealized) + watchlist + top lỗi đang lặp + equity curve cá nhân.
- **Verify:** widget kéo dữ liệu thật, số khớp các trang con.

---

## 3. WIRING & QUY ƯỚC

- Mọi query qua supabase-js, dựa RLS (user chỉ thấy dữ liệu của mình; thị trường đọc công khai). KHÔNG dùng service_role ở frontend.
- Tính P&L/báo cáo lệnh ĐÃ ở DB — frontend chỉ đọc, không tự tính lại.
- Định dạng: tiền VND có dấu chấm, giá nghìn đồng, % có dấu + màu, ngày dd/MM/yyyy, số tabular-nums.
- Loading = skeleton; rỗng = EmptyState; lỗi = thông báo rõ + retry.
- Responsive theo §16 layout-spec (bảng → card list mobile; báo cáo lệnh xếp dọc).

---

## 4. KHÔNG LÀM Ở PHASE 1 UI

Screener, mô phỏng (paper trading), trình tạo chiến lược không-code, leaderboard, báo cáo PDF định kỳ, tab Cơ bản/Khối ngoại, realtime intraday. → Phase 2/3.

---

## 5. DEFINITION OF DONE (UI Phase 1)

✅ Đăng nhập + disclaimer + dark mode.
✅ Bảng giá dữ liệu thật, màu giá VN đúng.
✅ Chi tiết CP có TradingView + chỉ báo.
✅ Tín hiệu → ghi vào sổ lệnh pre-fill.
✅ Backtest hiển thị KPI + equity curve vs VN-Index.
✅ Cảnh báo tạo/nhận được.
✅ **Sổ lệnh: ghi lệnh → bán → báo cáo lệnh hiển thị đúng (điểm sai/tốt, discipline, bài học).**
✅ Dashboard tổng hợp khớp số.
✅ RLS kín, responsive mobile, không lộ path nội bộ/key.

---

## 6. PROMPT KHỞI ĐỘNG (dán vào Antigravity)

> Context: đọc `01-FUNCTIONAL-SPEC.md`, `02-LAYOUT-SPEC.md`, `04-PHASE1-UI-BRIEF.md`. DB Phase 1 đã dựng xong trên Supabase.
>
> Nhiệm vụ: dựng frontend React + Vite + TypeScript + Tailwind + shadcn, đấu nối Supabase qua supabase-js, theo thứ tự màn ở mục 2 của UI brief. Bắt đầu **Step 2.0 (setup stack + design tokens + dark mode)** rồi **Step 2.1 (app shell + auth)**. Dùng design tokens và quy ước màu giá VN trong layout-spec. Dừng sau Step 2.1 để tôi review trước khi sang component nền tảng.
>
> Ràng buộc: dark mode mặc định; màu giá theo quy ước sàn VN (xanh tăng/đỏ giảm/tím trần/cyan sàn) chỉ cho số giá, accent xanh dương cho nút; mọi tính toán P&L lấy từ DB (không tính lại ở frontend); RLS — chỉ dùng anon key; responsive mobile. KHÔNG dựng Phase 2/3.

> **Mẹo:** ra lệnh từng Step (2.0 → 2.10), verify mới đi tiếp. Dựng `PriceTag`, `DataTable`, `TradeReportCard`, `TradingViewWidget` sớm (Step 2.2) vì tái dùng nhiều. Màn `/journal/:id` (báo cáo lệnh) là điểm nhấn — làm kỹ, test với 1 lệnh lời + 1 lệnh lỗ.

---

## 7. KHI ĐÃ CÓ STITCH EXPORT (dùng thay cho prompt mục 6)

Nếu bạn đã thiết kế xong trên Stitch và tải file nén về, làm theo cách này — Antigravity sẽ **chuyển mockup Stitch thành React thật**, không dựng lại từ đầu.

### 7.1. Chuẩn bị thư mục
- Giải nén bộ Stitch vào một thư mục tham chiếu trong project, ví dụ: `/design-reference/stitch/` (mỗi màn thường là 1 file HTML + Tailwind).
- KHÔNG để Antigravity build trực tiếp từ thư mục này như code chạy — nó chỉ là **nguồn tham chiếu hình ảnh/bố cục**.

### 7.2. Điều cần Antigravity hiểu về export Stitch
Export Stitch thường: HTML tĩnh, dữ liệu giả hardcode, style inline/lặp, KHÔNG chia component, token màu có thể lệch nhẹ so với `02-LAYOUT-SPEC.md`. Vì vậy Antigravity phải **chuẩn hóa**, không bê nguyên:
1. Lấy **bố cục + tinh thần hình ảnh** từ Stitch.
2. Tách thành **component tái dùng** theo kiến trúc ở mục 2 (`PriceTag`, `DataTable`, `SignalCard`, `TradeReportCard`...).
3. Thay dữ liệu giả bằng **dữ liệu thật từ Supabase**.
4. Chuẩn hóa màu/spacing/font về **design token trong `02-LAYOUT-SPEC.md`** (token là chuẩn cuối, Stitch chỉ tham khảo). Đặc biệt giữ đúng **quy ước màu giá VN** kể cả khi Stitch tô khác.

### 7.3. PROMPT KHỞI ĐỘNG (bản dùng khi CÓ Stitch export — dán vào Antigravity)

> Context: đọc `01-FUNCTIONAL-SPEC.md`, `02-LAYOUT-SPEC.md`, `04-PHASE1-UI-BRIEF.md`. DB Phase 1 đã dựng xong trên Supabase. Mockup giao diện đã thiết kế bằng Stitch, đặt tại `/design-reference/stitch/` (HTML + Tailwind tĩnh).
>
> Nhiệm vụ: dựng frontend React + Vite + TypeScript + Tailwind + shadcn, **dùng các file trong `/design-reference/stitch/` làm chuẩn hình ảnh/bố cục cho từng màn**, đấu nối Supabase qua supabase-js. Đi theo thứ tự màn ở mục 2 của UI brief. Bắt đầu Step 2.0 (setup) → 2.1 (app shell + auth), tham chiếu màn login/shell trong bộ Stitch. Dừng sau Step 2.1 để tôi review.
>
> Cách xử lý mockup Stitch: KHÔNG bê nguyên HTML tĩnh. Hãy (1) tách thành component tái dùng theo mục 2; (2) thay dữ liệu giả bằng dữ liệu thật từ Supabase; (3) chuẩn hóa màu/spacing/font về design token trong `02-LAYOUT-SPEC.md` — token là chuẩn cuối, Stitch chỉ là tham chiếu trực quan. Giữ đúng quy ước màu giá VN (xanh tăng/đỏ giảm/tím trần/cyan sàn) kể cả khi Stitch tô khác.
>
> Ràng buộc: dark mode mặc định; accent xanh dương cho nút; mọi tính toán P&L lấy từ DB; chỉ dùng anon key; responsive mobile; KHÔNG dựng Phase 2/3.

> **Mapping màn → file Stitch:** nói rõ cho Antigravity file nào ứng với route nào (vd `market.html → /market`, `journal-detail.html → /journal/:id`) để nó ghép đúng. Nếu Stitch đặt tên file khó hiểu, đổi tên trước cho dễ map.
