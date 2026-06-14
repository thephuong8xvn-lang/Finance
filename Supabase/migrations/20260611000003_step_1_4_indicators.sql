-- =====================================================================
-- STEP 1.4 — CHỈ BÁO KỸ THUẬT
-- Nền tảng tín hiệu chứng khoán VN — Phase 1
-- Tham chiếu: 01-FUNCTIONAL-SPEC §6 / 03-PHASE1-BUILD-BRIEF Step 1.4
--
-- Bảng `indicators` (long-format) — PK (symbol, date, indicator_code).
-- Mọi giá trị tính từ adj_close (§17). Engine Python ghi bằng service_role.
--
-- indicator_code dùng ở Phase 1:
--   MA20, MA50, MA200, EMA12, EMA26,
--   RSI14, MACD, MACD_SIGNAL, MACD_HIST,
--   BB_UPPER, BB_MID, BB_LOWER, VOL_MA20, ATR14,
--   CE (trần), FL (sàn), LOW_LIQ (thanh khoản thấp)  -- cờ: value = 1
-- =====================================================================

create table if not exists public.indicators (
  symbol         text not null references public.symbols (symbol) on delete cascade,
  date           date not null,
  indicator_code text not null,
  value          numeric,
  primary key (symbol, date, indicator_code)
);

comment on table public.indicators is 'Chỉ báo kỹ thuật long-format. Tính từ adj_close. PK (symbol,date,indicator_code) idempotent.';
comment on column public.indicators.indicator_code is 'MA/EMA/RSI/MACD/BB/VOL_MA20/ATR14 + cờ CE/FL/LOW_LIQ (value=1).';

-- Index (§17): PK đã phủ (symbol,date,indicator_code).
-- Thêm index lấy nhanh 1 chuỗi chỉ báo theo thời gian + quét theo phiên.
create index if not exists idx_indicators_symbol_code_date
  on public.indicators (symbol, indicator_code, date);
create index if not exists idx_indicators_code_date
  on public.indicators (indicator_code, date);

-- ---------------------------------------------------------------------
-- RLS — bảng thị trường: SELECT cho authenticated, ghi chỉ admin/service_role
-- ---------------------------------------------------------------------
alter table public.indicators enable row level security;

drop policy if exists indicators_select on public.indicators;
create policy indicators_select on public.indicators
  for select using (auth.role() = 'authenticated');

drop policy if exists indicators_modify on public.indicators;
create policy indicators_modify on public.indicators
  for all using (public.auth_is_admin()) with check (public.auth_is_admin());
