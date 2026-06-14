-- =====================================================================
-- STEP 1.5 — CHIẾN LƯỢC & TÍN HIỆU
-- Nền tảng tín hiệu chứng khoán VN — Phase 1
-- Tham chiếu: 01-FUNCTIONAL-SPEC §8 / 03-PHASE1-BUILD-BRIEF Step 1.5
--
-- Bảng `strategies` (§8.2) + `signals` (§8.3).
-- Seed 2 chiến lược hệ thống: MA_CROSS_50_200, RSI_OVERSOLD_BOUNCE.
-- Mọi tín hiệu truy vết được: strategy_id + snapshot_json (giá trị chỉ báo).
--
-- RLS: chiến lược/tín hiệu hệ thống → SELECT cho authenticated; ghi admin/service_role.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_type where typname='strategy_owner_type') then
    create type public.strategy_owner_type as enum ('system','user');
  end if;
  if not exists (select 1 from pg_type where typname='strategy_status') then
    create type public.strategy_status as enum ('draft','backtesting','validated','live','retired');
  end if;
  if not exists (select 1 from pg_type where typname='signal_type') then
    create type public.signal_type as enum ('buy','sell','take_profit','stop_loss');
  end if;
  if not exists (select 1 from pg_type where typname='signal_confidence') then
    create type public.signal_confidence as enum ('high','medium','low');
  end if;
  if not exists (select 1 from pg_type where typname='signal_status') then
    create type public.signal_status as enum ('active','expired','invalidated');
  end if;
end
$$;

-- ---------------------------------------------------------------------
-- strategies — §8.2
-- ---------------------------------------------------------------------
create table if not exists public.strategies (
  id                 uuid primary key default gen_random_uuid(),
  code               text unique not null,
  name               text not null,
  description        text,
  owner_type         public.strategy_owner_type not null default 'system',
  owner_user_id      uuid references auth.users (id) on delete cascade,  -- null nếu system
  config_json        jsonb not null default '{}'::jsonb,
  layers             text[] not null default array['technical'],
  status             public.strategy_status not null default 'draft',
  is_public          boolean not null default false,
  latest_backtest_id uuid,   -- FK -> backtest_results sẽ thêm ở Step 1.6
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

comment on table public.strategies is 'Chiến lược sinh tín hiệu. owner_type=system (admin) công khai; user (P2).';
comment on column public.strategies.config_json is 'Định nghĩa luật: entry/exit/filters/risk (xem §8.2).';
comment on column public.strategies.latest_backtest_id is 'FK tới backtest_results — ràng buộc thêm ở Step 1.6.';

drop trigger if exists trg_strategies_updated_at on public.strategies;
create trigger trg_strategies_updated_at
  before update on public.strategies
  for each row execute function public.set_updated_at();

-- Seed 2 chiến lược hệ thống (idempotent theo code)
insert into public.strategies (code, name, description, owner_type, layers, status, is_public, config_json)
values
(
  'MA_CROSS_50_200',
  'Cắt vàng MA50/200',
  'Mua khi MA50 cắt lên MA200 (golden cross); bán khi MA50 cắt xuống MA200 (death cross). Lọc thanh khoản GTGD ≥ 5 tỷ.',
  'system', array['technical'], 'live', true,
  $json$
  {
    "entry": { "rule": "cross_above", "fast": "MA50", "slow": "MA200" },
    "exit":  { "rule": "cross_below", "fast": "MA50", "slow": "MA200" },
    "filters": [
      { "field": "avg_value_20d", "op": ">=", "value": 5 },
      { "field": "exchange", "op": "in", "value": ["HOSE","HNX"] }
    ],
    "risk": { "stop_loss_pct": 8, "target_pct": 20, "max_position_pct": 10 }
  }
  $json$::jsonb
),
(
  'RSI_OVERSOLD_BOUNCE',
  'Bật lại từ quá bán (RSI)',
  'Mua khi RSI14 cắt lên 30 từ vùng quá bán; chốt khi RSI14 cắt xuống 70 từ vùng quá mua. Lọc thanh khoản GTGD ≥ 5 tỷ.',
  'system', array['technical'], 'live', true,
  $json$
  {
    "entry": { "rule": "rsi_cross_up", "indicator": "RSI14", "threshold": 30 },
    "exit":  { "rule": "rsi_cross_down", "indicator": "RSI14", "threshold": 70 },
    "filters": [
      { "field": "avg_value_20d", "op": ">=", "value": 5 }
    ],
    "risk": { "stop_loss_pct": 7, "target_pct": 15, "max_position_pct": 10 }
  }
  $json$::jsonb
)
on conflict (code) do update set
  name        = excluded.name,
  description = excluded.description,
  layers      = excluded.layers,
  status      = excluded.status,
  is_public   = excluded.is_public,
  config_json = excluded.config_json;

-- ---------------------------------------------------------------------
-- signals — §8.3
-- ---------------------------------------------------------------------
create table if not exists public.signals (
  id                  uuid primary key default gen_random_uuid(),
  strategy_id         uuid not null references public.strategies (id) on delete cascade,
  symbol              text not null references public.symbols (symbol) on delete cascade,
  signal_type         public.signal_type not null,
  generated_at        timestamptz not null default now(),  -- sau phiên đóng cửa
  trigger_date        date not null,                       -- phiên dữ liệu sinh tín hiệu
  price_at_signal     numeric,
  suggested_stop_loss numeric,
  suggested_target    numeric,
  confidence          public.signal_confidence not null default 'high',
  rationale           text,
  snapshot_json       jsonb,   -- giá trị chỉ báo tại thời điểm sinh (audit)
  status              public.signal_status not null default 'active',
  created_at          timestamptz not null default now(),
  -- một sự kiện = (chiến lược, mã, phiên, loại) → idempotent khi engine chạy lại
  constraint signals_event_uniq unique (strategy_id, symbol, trigger_date, signal_type)
);

comment on table public.signals is 'Tín hiệu cụ thể, truy vết về strategy + snapshot_json. Sinh bởi Python engine (service_role).';

-- Index (§17): truy vấn theo chiến lược + phiên, và bảng tín hiệu mới nhất theo mã
create index if not exists idx_signals_strategy_trigger on public.signals (strategy_id, trigger_date desc);
create index if not exists idx_signals_symbol_date      on public.signals (symbol, trigger_date desc);
create index if not exists idx_signals_status           on public.signals (status);

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
alter table public.strategies enable row level security;
drop policy if exists strategies_select on public.strategies;
create policy strategies_select on public.strategies
  for select using (
    auth.role() = 'authenticated'
    and (is_public or owner_type = 'system' or owner_user_id = auth.uid())
  );
drop policy if exists strategies_modify on public.strategies;
create policy strategies_modify on public.strategies
  for all using (public.auth_is_admin()) with check (public.auth_is_admin());

alter table public.signals enable row level security;
drop policy if exists signals_select on public.signals;
create policy signals_select on public.signals
  for select using (auth.role() = 'authenticated');
drop policy if exists signals_modify on public.signals;
create policy signals_modify on public.signals
  for all using (public.auth_is_admin()) with check (public.auth_is_admin());
