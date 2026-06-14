-- =====================================================================
-- STEP P2.2 — Dữ liệu cơ bản + khối ngoại + corporate actions
-- Spec: 01-FUNCTIONAL-SPEC §7.1 (fundamentals), §5.8 (corporate_actions),
--       §5.9 (foreign_trading). RLS nhóm "thị trường".
-- =====================================================================

-- =====================================================================
-- fundamentals — §7.1. PK (symbol, period).
-- period: '2026Q1' (quý) hoặc '2025' (năm). Đơn vị tiền: TỶ ĐỒNG.
-- Nguồn: vnstock KBS ratio (P/E, P/B, ROE TTM, tăng trưởng YoY...)
--        + VCI income_statement (doanh thu/LNST). Bản community giới hạn
--        4 kỳ gần nhất/lần gọi — tích lũy dần theo thời gian.
-- =====================================================================
create table if not exists public.fundamentals (
  symbol             text not null references public.symbols (symbol) on delete cascade,
  period             text not null,            -- '2026Q1' / '2025'
  period_type        text not null check (period_type in ('quarter','annual')),
  revenue            numeric,                  -- doanh thu thuần (tỷ đồng)
  net_profit         numeric,                  -- LNST cổ đông cty mẹ (tỷ đồng)
  eps                numeric,                  -- EPS trailing 4 quý (đồng)
  pe                 numeric,
  pb                 numeric,
  ps                 numeric,
  roe                numeric,                  -- % (TTM)
  roa                numeric,                  -- % (TTM)
  debt_to_equity     numeric,                  -- nợ vay / VCSH (%)
  gross_margin       numeric,                  -- %
  net_margin         numeric,                  -- %
  revenue_growth_yoy numeric,                  -- % tăng trưởng doanh thu YoY
  profit_growth_yoy  numeric,                  -- % tăng trưởng LNST YoY
  market_cap         numeric,                  -- vốn hóa (tỷ đồng)
  updated_at         timestamptz not null default now(),
  primary key (symbol, period)
);

comment on table public.fundamentals is 'Chỉ số cơ bản theo kỳ (quý/năm). PK (symbol,period) idempotent. Tiền: tỷ đồng.';

create index if not exists idx_fundamentals_period on public.fundamentals (period_type, period);

drop trigger if exists trg_fundamentals_updated_at on public.fundamentals;
create trigger trg_fundamentals_updated_at
  before update on public.fundamentals
  for each row execute function public.set_updated_at();

-- =====================================================================
-- corporate_actions — §5.8 (cổ tức/chia tách/phát hành, ngày GDKHQ)
-- Unique (symbol, ex_date, type) để upsert idempotent.
-- =====================================================================
create table if not exists public.corporate_actions (
  id      uuid primary key default gen_random_uuid(),
  symbol  text not null references public.symbols (symbol) on delete cascade,
  ex_date date not null,                       -- ngày GD không hưởng quyền
  type    text not null check (type in ('cash_dividend','stock_dividend','stock_split','rights_issue')),
  ratio   numeric,                             -- tỷ lệ (vd 0.1 = 10%)
  value   numeric,                             -- giá trị (đồng/CP với cổ tức tiền)
  note    text,
  created_at timestamptz not null default now(),
  unique (symbol, ex_date, type)
);

comment on table public.corporate_actions is 'Sự kiện quyền: cổ tức tiền/CP, chia tách, phát hành. Dùng đối chiếu adj_close + cảnh báo GDKHQ.';

create index if not exists idx_corporate_actions_ex_date on public.corporate_actions (ex_date);

-- =====================================================================
-- foreign_trading — §5.9 (KL/GT khối ngoại theo phiên)
-- Snapshot EOD từ price_board — tích lũy từ ngày bật job (không backfill được).
-- =====================================================================
create table if not exists public.foreign_trading (
  symbol           text not null references public.symbols (symbol) on delete cascade,
  date             date not null,
  buy_volume       bigint,
  sell_volume      bigint,
  buy_value        numeric,                    -- đồng
  sell_value       numeric,                    -- đồng
  net_value        numeric,                    -- mua - bán (đồng)
  current_room_pct numeric,                    -- % room ngoại còn lại
  primary key (symbol, date)
);

comment on table public.foreign_trading is 'Giao dịch khối ngoại EOD. PK (symbol,date). Tích lũy từ khi bật job P2.2.';

create index if not exists idx_foreign_trading_date on public.foreign_trading (date);

-- =====================================================================
-- RLS — nhóm "thị trường": đọc authenticated, ghi admin/service_role
-- =====================================================================
alter table public.fundamentals enable row level security;
drop policy if exists fundamentals_select on public.fundamentals;
create policy fundamentals_select on public.fundamentals
  for select using (auth.role() = 'authenticated');
drop policy if exists fundamentals_modify on public.fundamentals;
create policy fundamentals_modify on public.fundamentals
  for all using (public.auth_is_admin()) with check (public.auth_is_admin());

alter table public.corporate_actions enable row level security;
drop policy if exists corporate_actions_select on public.corporate_actions;
create policy corporate_actions_select on public.corporate_actions
  for select using (auth.role() = 'authenticated');
drop policy if exists corporate_actions_modify on public.corporate_actions;
create policy corporate_actions_modify on public.corporate_actions
  for all using (public.auth_is_admin()) with check (public.auth_is_admin());

alter table public.foreign_trading enable row level security;
drop policy if exists foreign_trading_select on public.foreign_trading;
create policy foreign_trading_select on public.foreign_trading
  for select using (auth.role() = 'authenticated');
drop policy if exists foreign_trading_modify on public.foreign_trading;
create policy foreign_trading_modify on public.foreign_trading
  for all using (public.auth_is_admin()) with check (public.auth_is_admin());
