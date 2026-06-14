-- =====================================================================
-- STEP P3.7 — Tự động đặt lệnh qua broker API (TÙY CHỌN, RỦI RO CAO)
-- Spec: 06-PHASE3-BUILD-BRIEF §2 (Step P3.7). Phạm vi build hiện tại:
--   SCAFFOLDING DRY-RUN — mặc định TẮT (armed=false) + chế độ dry_run mặc định.
--   KHÔNG nối broker thật trong bản này (adapter dry-run); adapter shape theo
--   SSI FastConnect để nối sau khi đã xoay secret + xác nhận rủi ro.
--
-- Nhiều rào chắn (đều ép ở engine execute_orders.py):
--   - Kill switch toàn cục per-user: auto_execute_settings.armed (mặc định FALSE).
--   - Dry-run mặc định: execution_mode='dry_run'; sang 'live' cần accepted_risk_terms_at.
--   - Giới hạn cứng: max_daily_orders, max_order_value + tái dùng profiles
--     (max_position_pct, max_open_positions, max_portfolio_drawdown_pct của P2.4).
--   - Bật per-strategy thủ công: strategies.auto_execute (mặc định FALSE), chỉ
--     chiến lược user validated/live mới được bật (UI + engine kiểm).
--   - Idempotency: broker_orders.idempotency_key UNIQUE → không đặt trùng.
--   - Audit đầy đủ: risk_check_json ghi mọi check TRƯỚC khi (giả lập) gửi.
--
-- RLS: cá nhân. broker_orders chỉ chủ đọc (engine ghi bằng service_role).
-- =====================================================================

-- ---------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_type where typname='broker_order_side') then
    create type public.broker_order_side as enum ('buy','sell');
  end if;
  if not exists (select 1 from pg_type where typname='execution_mode') then
    create type public.execution_mode as enum ('dry_run','live');
  end if;
  if not exists (select 1 from pg_type where typname='broker_order_status') then
    -- pending: chờ xử lý; dry_run: giả lập gửi thành công; submitted: đã gửi broker thật;
    -- rejected: chặn bởi risk gate (KHÔNG gửi); error: lỗi khi gửi; cancelled: hủy.
    create type public.broker_order_status as enum
      ('pending','dry_run','submitted','rejected','error','cancelled');
  end if;
end
$$;

-- ---------------------------------------------------------------------
-- auto_execute_settings — kill switch + cấu hình per-user (1 row / user)
-- ---------------------------------------------------------------------
create table if not exists public.auto_execute_settings (
  user_id                 uuid primary key references auth.users (id) on delete cascade,
  armed                   boolean not null default false,       -- KILL SWITCH (mặc định TẮT)
  execution_mode          public.execution_mode not null default 'dry_run',
  max_daily_orders        int not null default 5,
  max_order_value         numeric not null default 50000000,    -- 50 triệu ₫ / lệnh
  accepted_risk_terms_at  timestamptz,                          -- bắt buộc trước khi sang live
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),

  constraint auto_exec_daily_orders_nonneg check (max_daily_orders >= 0),
  constraint auto_exec_order_value_nonneg  check (max_order_value >= 0)
);

comment on table public.auto_execute_settings is 'P3.7 — kill switch + giới hạn cứng đặt lệnh tự động per-user. armed mặc định FALSE; live cần accepted_risk_terms_at.';

drop trigger if exists trg_auto_exec_updated_at on public.auto_execute_settings;
create trigger trg_auto_exec_updated_at
  before update on public.auto_execute_settings
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- strategies.auto_execute — bật đặt lệnh tự động cho từng chiến lược
-- ---------------------------------------------------------------------
alter table public.strategies
  add column if not exists auto_execute boolean not null default false;

comment on column public.strategies.auto_execute is 'P3.7 — bật đặt lệnh tự động cho chiến lược này (chỉ chiến lược user validated/live; mặc định FALSE).';

-- ---------------------------------------------------------------------
-- broker_orders — nhật ký lệnh tự động (mọi lệnh đều ghi TRƯỚC khi gửi)
-- ---------------------------------------------------------------------
create table if not exists public.broker_orders (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users (id) on delete cascade,
  strategy_id     uuid references public.strategies (id) on delete set null,
  signal_id       uuid references public.signals (id) on delete set null,
  symbol          text not null references public.symbols (symbol) on delete cascade,
  side            public.broker_order_side not null,
  order_type      text not null default 'limit',           -- limit / market
  quantity        int not null check (quantity > 0),
  limit_price     numeric,
  est_value       numeric,                                  -- quantity * giá ước tính (₫)
  mode            public.execution_mode not null default 'dry_run',
  status          public.broker_order_status not null default 'pending',
  idempotency_key text not null unique,                     -- chống đặt trùng
  risk_check_json jsonb,                                    -- {passed, checks[], reason}
  broker_ref      text,                                     -- mã tham chiếu (giả lập/thật)
  error           text,
  submitted_at    timestamptz,
  created_at      timestamptz not null default now()
);

comment on table public.broker_orders is 'P3.7 — nhật ký lệnh tự động. status=rejected = bị risk gate chặn (KHÔNG gửi); dry_run = giả lập; submitted = gửi broker thật. RLS: chủ đọc, engine ghi service_role.';
create index if not exists idx_broker_orders_user_time on public.broker_orders (user_id, created_at desc);
create index if not exists idx_broker_orders_user_day  on public.broker_orders (user_id, created_at);
create index if not exists idx_broker_orders_strategy  on public.broker_orders (strategy_id);

-- ---------------------------------------------------------------------
-- RLS — cá nhân
-- ---------------------------------------------------------------------
alter table public.auto_execute_settings enable row level security;
drop policy if exists auto_exec_own on public.auto_execute_settings;
create policy auto_exec_own on public.auto_execute_settings
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- broker_orders: chủ sở hữu CHỈ đọc (engine ghi bằng service_role → bypass RLS).
-- Không mở INSERT/UPDATE cho client để tránh user tự chèn lệnh né risk gate.
alter table public.broker_orders enable row level security;
drop policy if exists broker_orders_select on public.broker_orders;
create policy broker_orders_select on public.broker_orders
  for select using (user_id = auth.uid());
