-- =====================================================================
-- STEP 1.6 — BACKTEST & KIỂM ĐỊNH
-- Nền tảng tín hiệu chứng khoán VN — Phase 1
-- Tham chiếu: 01-FUNCTIONAL-SPEC §9 / 03-PHASE1-BUILD-BRIEF Step 1.6
--
-- - Bảng `index_history` (VN-Index...) làm benchmark; Step 1.9 vnindex_return()
--   sẽ tái sử dụng bảng này.
-- - Bảng `backtest_results` (§9.3) — lưu KPI + equity_curve + trades + fees_config.
-- - Gắn FK strategies.latest_backtest_id -> backtest_results.
-- - RLS: bảng thị trường, SELECT authenticated, ghi admin/service_role.
-- =====================================================================

-- ---------------------------------------------------------------------
-- index_history — giá chỉ số (benchmark). VN-Index là 1 chuỗi điểm số.
-- ---------------------------------------------------------------------
create table if not exists public.index_history (
  index_code text not null,            -- VNINDEX, VN30, HNXINDEX...
  date       date not null,
  open       numeric,
  high       numeric,
  low        numeric,
  close      numeric,                  -- giá trị chỉ số (điểm)
  volume     bigint,
  value      numeric,
  primary key (index_code, date)
);

comment on table public.index_history is 'Lịch sử chỉ số (VN-Index...) làm benchmark backtest & so sánh lệnh. PK (index_code,date).';

create index if not exists idx_index_history_date on public.index_history (date);

-- ---------------------------------------------------------------------
-- Enum phương pháp kiểm định
-- ---------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_type where typname='backtest_validation_method') then
    create type public.backtest_validation_method as enum ('train_test','walk_forward','in_sample_only');
  end if;
end
$$;

-- ---------------------------------------------------------------------
-- backtest_results — §9.3
-- ---------------------------------------------------------------------
create table if not exists public.backtest_results (
  id                   uuid primary key default gen_random_uuid(),
  strategy_id          uuid not null references public.strategies (id) on delete cascade,
  run_at               timestamptz not null default now(),
  period_from          date not null,
  period_to            date not null,
  universe             text,                  -- "VN30" / "HOSE GTGD≥5 tỷ"...
  initial_capital      numeric not null,
  total_return_pct     numeric,
  cagr_pct             numeric,
  sharpe_ratio         numeric,
  max_drawdown_pct     numeric,
  win_rate_pct         numeric,
  profit_factor        numeric,
  total_trades         int,
  avg_holding_days     numeric,
  benchmark_return_pct numeric,               -- VN-Index cùng kỳ
  alpha_vs_benchmark   numeric,               -- vượt index sau phí
  validation_method    public.backtest_validation_method not null default 'in_sample_only',
  is_overfit_warning   boolean not null default false,
  equity_curve_json    jsonb,                 -- đường vốn (kèm benchmark) để vẽ
  trades_json          jsonb,                 -- danh sách lệnh mô phỏng
  fees_config_json     jsonb,                 -- snapshot phí/thuế/slippage đã dùng
  created_at           timestamptz not null default now()
);

comment on table public.backtest_results is 'Kết quả backtest. Tính đủ phí/thuế 0.1%/slippage/T+2/lô 100, không look-ahead.';
comment on column public.backtest_results.fees_config_json is 'Audit: snapshot tham số phí mua/bán + thuế bán 0.1% + slippage + T+2 + lô.';

create index if not exists idx_backtest_strategy on public.backtest_results (strategy_id, run_at desc);

-- FK strategies.latest_backtest_id -> backtest_results (đặt sau khi bảng tồn tại)
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'strategies_latest_backtest_fk'
  ) then
    alter table public.strategies
      add constraint strategies_latest_backtest_fk
      foreign key (latest_backtest_id) references public.backtest_results (id)
      on delete set null;
  end if;
end
$$;

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
alter table public.index_history enable row level security;
drop policy if exists index_history_select on public.index_history;
create policy index_history_select on public.index_history
  for select using (auth.role() = 'authenticated');
drop policy if exists index_history_modify on public.index_history;
create policy index_history_modify on public.index_history
  for all using (public.auth_is_admin()) with check (public.auth_is_admin());

alter table public.backtest_results enable row level security;
drop policy if exists backtest_results_select on public.backtest_results;
create policy backtest_results_select on public.backtest_results
  for select using (auth.role() = 'authenticated');
drop policy if exists backtest_results_modify on public.backtest_results;
create policy backtest_results_modify on public.backtest_results
  for all using (public.auth_is_admin()) with check (public.auth_is_admin());
