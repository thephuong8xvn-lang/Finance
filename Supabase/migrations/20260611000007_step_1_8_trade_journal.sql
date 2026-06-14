-- =====================================================================
-- STEP 1.8 — SỔ LỆNH (trade_journal) ⭐
-- Nền tảng tín hiệu chứng khoán VN — Phase 1
-- Tham chiếu: 01-FUNCTIONAL-SPEC §11 / 03-PHASE1-BUILD-BRIEF Step 1.8
--
-- - Bảng `trade_journal` (§11.2): lệnh THẬT người dùng đã đặt tại CTCK.
-- - RLS: chỉ chủ sở hữu (user_id = auth.uid()).
-- - Trigger apply_trade_defaults(): tự tính phí mua/bán + THUẾ BÁN 0.1% (đặc thù VN)
--   khi để trống → mọi tính toán tiền nằm ở Postgres (không để frontend tự tính).
-- - Function recalc_open_trade_pnl(): định giá lại lệnh OPEN (unrealized) theo giá
--   đóng cửa mới nhất (§11.3).
-- (Tính P&L khi đóng lệnh + sinh báo cáo: Step 1.9.)
-- =====================================================================

-- ---------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_type where typname='trade_entry_type') then
    create type public.trade_entry_type as enum ('signal_based','manual');
  end if;
  if not exists (select 1 from pg_type where typname='trade_exit_reason') then
    create type public.trade_exit_reason as enum
      ('hit_target','hit_stop','manual_discretion','signal_exit','panic','other');
  end if;
  if not exists (select 1 from pg_type where typname='trade_status') then
    create type public.trade_status as enum ('open','closed');
  end if;
end
$$;

-- Hằng số đặc thù VN
--   thuế bán = 0.1% giá trị bán (bắt buộc)
--   phí CTCK mặc định = profiles.broker_fee_pct (mặc định 0.15%/chiều)
create or replace function public.vn_sell_tax_pct()
returns numeric language sql immutable as $$ select 0.10::numeric $$;

-- ---------------------------------------------------------------------
-- trade_journal — §11.2
-- ---------------------------------------------------------------------
create table if not exists public.trade_journal (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null references auth.users (id) on delete cascade,
  symbol             text not null references public.symbols (symbol) on delete restrict,
  source_signal_id   uuid references public.signals (id) on delete set null,
  source_strategy_id uuid references public.strategies (id) on delete set null,
  entry_type         public.trade_entry_type not null default 'manual',
  -- --- Vào lệnh ---
  entry_date         date not null,
  entry_price        numeric not null check (entry_price > 0),
  quantity           int not null check (quantity > 0),
  entry_fee          numeric,                 -- null → trigger tính theo broker_fee_pct
  planned_stop_loss  numeric,
  planned_target     numeric,
  entry_rationale    text,
  conviction         int check (conviction between 1 and 5),
  -- --- Thoát lệnh ---
  exit_date          date,
  exit_price         numeric check (exit_price is null or exit_price > 0),
  exit_fee           numeric,                 -- null → trigger tính khi đóng
  sell_tax           numeric,                 -- null → trigger tính 0.1% khi đóng
  exit_reason        public.trade_exit_reason,
  -- --- Trạng thái ---
  status             public.trade_status not null default 'open',
  -- --- Định giá lệnh mở (unrealized) — recalc_open_trade_pnl() cập nhật ---
  current_price      numeric,
  unrealized_pnl     numeric,
  unrealized_pnl_pct numeric,
  valued_at          timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),

  constraint trade_closed_needs_exit
    check (status = 'open' or (exit_date is not null and exit_price is not null))
);

comment on table public.trade_journal is 'Sổ lệnh THẬT của người dùng. RLS theo user_id. Đầu vào cho Báo cáo lệnh (Step 1.9).';
comment on column public.trade_journal.sell_tax is 'Thuế bán 0.1% (đặc thù VN) — tự tính khi đóng nếu để trống.';

-- Index bắt buộc (§17): trade_journal(user_id,status)
create index if not exists idx_trade_journal_user_status on public.trade_journal (user_id, status);
create index if not exists idx_trade_journal_symbol      on public.trade_journal (symbol);
create index if not exists idx_trade_journal_signal      on public.trade_journal (source_signal_id);

-- ---------------------------------------------------------------------
-- Trigger: apply_trade_defaults() — tự tính phí + thuế bán 0.1% nếu để trống
-- ---------------------------------------------------------------------
create or replace function public.apply_trade_defaults()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_fee_pct numeric;
begin
  select coalesce(broker_fee_pct, 0.15) into v_fee_pct
    from public.profiles where id = new.user_id;
  v_fee_pct := coalesce(v_fee_pct, 0.15);

  -- phí mua
  if new.entry_fee is null then
    new.entry_fee := round(new.entry_price * new.quantity * v_fee_pct / 100.0);
  end if;

  -- khi đóng lệnh: phí bán + thuế bán 0.1%
  if new.status = 'closed' and new.exit_price is not null then
    if new.exit_fee is null then
      new.exit_fee := round(new.exit_price * new.quantity * v_fee_pct / 100.0);
    end if;
    if new.sell_tax is null then
      new.sell_tax := round(new.exit_price * new.quantity * public.vn_sell_tax_pct() / 100.0);
    end if;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_trade_defaults on public.trade_journal;
create trigger trg_trade_defaults
  before insert or update on public.trade_journal
  for each row execute function public.apply_trade_defaults();

-- ---------------------------------------------------------------------
-- Function: recalc_open_trade_pnl() — định giá lại lệnh OPEN (unrealized) §11.3
-- Dùng giá đóng cửa mới nhất mỗi mã. Trả về số lệnh đã cập nhật.
-- ---------------------------------------------------------------------
create or replace function public.recalc_open_trade_pnl()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  n integer;
begin
  with latest as (
    select distinct on (symbol) symbol, close
    from public.price_history
    order by symbol, date desc
  )
  update public.trade_journal t set
    current_price      = l.close,
    unrealized_pnl     = (l.close - t.entry_price) * t.quantity - coalesce(t.entry_fee, 0),
    unrealized_pnl_pct = round(
        ((l.close - t.entry_price) * t.quantity - coalesce(t.entry_fee, 0))
        / nullif(t.entry_price * t.quantity + coalesce(t.entry_fee, 0), 0) * 100, 4),
    valued_at          = now()
  from latest l
  where t.status = 'open' and l.symbol = t.symbol;

  get diagnostics n = row_count;
  return n;
end;
$$;

comment on function public.recalc_open_trade_pnl() is 'Định giá lại mọi lệnh OPEN theo giá đóng cửa mới nhất (unrealized P&L). Chạy hằng ngày sau EOD.';

-- ---------------------------------------------------------------------
-- RLS — bảng cá nhân: chỉ chủ sở hữu
-- ---------------------------------------------------------------------
alter table public.trade_journal enable row level security;
drop policy if exists trade_journal_own on public.trade_journal;
create policy trade_journal_own on public.trade_journal
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
