-- =====================================================================
-- STEP P2.5 — Paper trading (danh mục mô phỏng) — spec §11.4
-- Tách biệt hoàn toàn sổ lệnh thật. Logic tiền ở Postgres function:
--   paper_buy / paper_sell enforce: đủ tiền, lô 100, T+2, phí theo
--   profiles.broker_fee_pct, thuế bán 0.1%, risk limits (max_position_pct,
--   max_open_positions). recalc_paper_portfolios() định giá EOD.
-- =====================================================================

create table if not exists public.paper_portfolios (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users (id) on delete cascade,
  name            text not null,
  initial_capital numeric not null check (initial_capital > 0),
  cash_balance    numeric not null,
  created_at      timestamptz not null default now()
);

create index if not exists idx_paper_portfolios_user on public.paper_portfolios (user_id);

create table if not exists public.paper_positions (
  portfolio_id      uuid not null references public.paper_portfolios (id) on delete cascade,
  symbol            text not null references public.symbols (symbol),
  quantity          int not null check (quantity >= 0),
  avg_cost          numeric not null default 0,   -- giá vốn TB (đồng, gồm phí mua)
  t_plus_lock_until date,                          -- chưa qua ngày này thì chưa bán được (T+2)
  updated_at        timestamptz not null default now(),
  primary key (portfolio_id, symbol)
);

create table if not exists public.paper_trades (
  id           uuid primary key default gen_random_uuid(),
  portfolio_id uuid not null references public.paper_portfolios (id) on delete cascade,
  user_id      uuid not null references auth.users (id) on delete cascade,
  symbol       text not null references public.symbols (symbol),
  side         text not null check (side in ('buy','sell')),
  trade_date   date not null default current_date,
  price        numeric not null check (price > 0),   -- đồng
  quantity     int not null check (quantity > 0),
  fee          numeric not null default 0,
  tax          numeric not null default 0,            -- thuế bán 0.1%
  net_pnl      numeric,                               -- chỉ với lệnh bán (FIFO theo avg_cost)
  created_at   timestamptz not null default now()
);

create index if not exists idx_paper_trades_portfolio on public.paper_trades (portfolio_id, trade_date);

create table if not exists public.paper_equity_history (
  portfolio_id uuid not null references public.paper_portfolios (id) on delete cascade,
  date         date not null,
  equity       numeric not null,                      -- cash + giá trị vị thế theo close mới nhất
  primary key (portfolio_id, date)
);

-- =====================================================================
-- paper_buy(portfolio_id, symbol, qty, price)
-- Trả jsonb {ok, error?, ...}. price theo ĐỒNG.
-- =====================================================================
create or replace function public.paper_buy(
  p_portfolio_id uuid,
  p_symbol       text,
  p_qty          int,
  p_price        numeric
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  pf            record;
  prof          record;
  v_fee_pct     numeric;
  v_fee         numeric;
  v_cost        numeric;
  v_open_count  int;
  v_position_value numeric;
  v_lock_until  date;
begin
  select * into pf from public.paper_portfolios where id = p_portfolio_id and user_id = auth.uid();
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Không tìm thấy danh mục.');
  end if;

  if p_qty <= 0 or p_qty % 100 <> 0 then
    return jsonb_build_object('ok', false, 'error', 'Khối lượng phải là bội số của lô 100.');
  end if;
  if p_price <= 0 then
    return jsonb_build_object('ok', false, 'error', 'Giá không hợp lệ.');
  end if;
  if not exists (select 1 from public.symbols where symbol = p_symbol and is_active) then
    return jsonb_build_object('ok', false, 'error', 'Mã không tồn tại hoặc đã hủy niêm yết.');
  end if;

  select broker_fee_pct, max_position_pct, max_open_positions
    into prof from public.profiles where id = auth.uid();
  v_fee_pct := coalesce(prof.broker_fee_pct, 0.15);

  v_fee  := round(p_price * p_qty * v_fee_pct / 100, 0);
  v_cost := p_price * p_qty + v_fee;

  if v_cost > pf.cash_balance then
    return jsonb_build_object('ok', false, 'error',
      format('Không đủ tiền: cần %s, còn %s.', v_cost, pf.cash_balance));
  end if;

  -- risk limit: số vị thế mở tối đa
  select count(*) into v_open_count
  from public.paper_positions
  where portfolio_id = p_portfolio_id and quantity > 0 and symbol <> p_symbol;
  if v_open_count + 1 > coalesce(prof.max_open_positions, 10) then
    return jsonb_build_object('ok', false, 'error',
      format('Vượt số vị thế mở tối đa (%s).', coalesce(prof.max_open_positions, 10)));
  end if;

  -- risk limit: % vốn cho 1 vị thế (tính trên vốn ban đầu)
  select coalesce(sum(quantity * avg_cost), 0) into v_position_value
  from public.paper_positions where portfolio_id = p_portfolio_id and symbol = p_symbol;
  if (v_position_value + v_cost) > pf.initial_capital * coalesce(prof.max_position_pct, 10) / 100 then
    return jsonb_build_object('ok', false, 'error',
      format('Vượt trần %s%% vốn cho một vị thế.', coalesce(prof.max_position_pct, 10)));
  end if;

  -- T+2: 2 ngày GIAO DỊCH sau hôm nay (theo lịch phiên price_history)
  select min(date) into v_lock_until from (
    select distinct date from public.price_history
    where date > current_date
    union
    select distinct date + 1 from public.price_history where date >= current_date
  ) d where date >= current_date + 2;
  v_lock_until := coalesce(v_lock_until, current_date + 2);

  update public.paper_portfolios
     set cash_balance = cash_balance - v_cost
   where id = p_portfolio_id;

  insert into public.paper_positions (portfolio_id, symbol, quantity, avg_cost, t_plus_lock_until)
  values (p_portfolio_id, p_symbol, p_qty, v_cost / p_qty, v_lock_until)
  on conflict (portfolio_id, symbol) do update
     set avg_cost = (paper_positions.quantity * paper_positions.avg_cost + excluded.quantity * excluded.avg_cost)
                    / (paper_positions.quantity + excluded.quantity),
         quantity = paper_positions.quantity + excluded.quantity,
         t_plus_lock_until = excluded.t_plus_lock_until,
         updated_at = now();

  insert into public.paper_trades (portfolio_id, user_id, symbol, side, price, quantity, fee)
  values (p_portfolio_id, auth.uid(), p_symbol, 'buy', p_price, p_qty, v_fee);

  return jsonb_build_object('ok', true, 'fee', v_fee, 'cost', v_cost, 'lock_until', v_lock_until);
end;
$$;

-- =====================================================================
-- paper_sell(portfolio_id, symbol, qty, price)
-- =====================================================================
create or replace function public.paper_sell(
  p_portfolio_id uuid,
  p_symbol       text,
  p_qty          int,
  p_price        numeric
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  pf       record;
  pos      record;
  prof     record;
  v_fee_pct numeric;
  v_fee    numeric;
  v_tax    numeric;
  v_proceeds numeric;
  v_pnl    numeric;
begin
  select * into pf from public.paper_portfolios where id = p_portfolio_id and user_id = auth.uid();
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Không tìm thấy danh mục.');
  end if;

  if p_qty <= 0 or p_qty % 100 <> 0 then
    return jsonb_build_object('ok', false, 'error', 'Khối lượng phải là bội số của lô 100.');
  end if;

  select * into pos from public.paper_positions
   where portfolio_id = p_portfolio_id and symbol = p_symbol;
  if not found or pos.quantity < p_qty then
    return jsonb_build_object('ok', false, 'error', 'Không đủ cổ phiếu trong danh mục.');
  end if;
  if pos.t_plus_lock_until is not null and current_date < pos.t_plus_lock_until then
    return jsonb_build_object('ok', false, 'error',
      format('Chưa qua T+2 — bán được từ %s.', pos.t_plus_lock_until));
  end if;

  select broker_fee_pct into prof from public.profiles where id = auth.uid();
  v_fee_pct := coalesce(prof.broker_fee_pct, 0.15);

  v_fee      := round(p_price * p_qty * v_fee_pct / 100, 0);
  v_tax      := round(p_price * p_qty * 0.1 / 100, 0);          -- thuế bán 0.1%
  v_proceeds := p_price * p_qty - v_fee - v_tax;
  v_pnl      := v_proceeds - pos.avg_cost * p_qty;              -- avg_cost đã gồm phí mua

  update public.paper_portfolios
     set cash_balance = cash_balance + v_proceeds
   where id = p_portfolio_id;

  update public.paper_positions
     set quantity = quantity - p_qty, updated_at = now()
   where portfolio_id = p_portfolio_id and symbol = p_symbol;
  delete from public.paper_positions
   where portfolio_id = p_portfolio_id and symbol = p_symbol and quantity = 0;

  insert into public.paper_trades (portfolio_id, user_id, symbol, side, price, quantity, fee, tax, net_pnl)
  values (p_portfolio_id, auth.uid(), p_symbol, 'sell', p_price, p_qty, v_fee, v_tax, v_pnl);

  return jsonb_build_object('ok', true, 'fee', v_fee, 'tax', v_tax, 'proceeds', v_proceeds, 'net_pnl', v_pnl);
end;
$$;

-- =====================================================================
-- recalc_paper_portfolios() — định giá EOD + lưu equity (service_role gọi cuối run EOD)
-- =====================================================================
create or replace function public.recalc_paper_portfolios()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  n int;
begin
  insert into public.paper_equity_history (portfolio_id, date, equity)
  select
    pf.id,
    coalesce((select max(date) from public.price_history), current_date),
    pf.cash_balance + coalesce((
      select sum(pp.quantity * coalesce(lp.close, pp.avg_cost))
      from public.paper_positions pp
      left join lateral (
        select close from public.price_history ph
        where ph.symbol = pp.symbol order by date desc limit 1
      ) lp on true
      where pp.portfolio_id = pf.id and pp.quantity > 0
    ), 0)
  from public.paper_portfolios pf
  on conflict (portfolio_id, date) do update set equity = excluded.equity;
  get diagnostics n = row_count;
  return n;
end;
$$;

-- =====================================================================
-- RLS — cá nhân (bảng con đi theo portfolio của chủ sở hữu)
-- =====================================================================
alter table public.paper_portfolios enable row level security;
drop policy if exists paper_portfolios_own on public.paper_portfolios;
create policy paper_portfolios_own on public.paper_portfolios
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

alter table public.paper_positions enable row level security;
drop policy if exists paper_positions_own on public.paper_positions;
create policy paper_positions_own on public.paper_positions
  for all using (
    exists (select 1 from public.paper_portfolios pf
            where pf.id = portfolio_id and pf.user_id = auth.uid())
  ) with check (
    exists (select 1 from public.paper_portfolios pf
            where pf.id = portfolio_id and pf.user_id = auth.uid())
  );

alter table public.paper_trades enable row level security;
drop policy if exists paper_trades_own on public.paper_trades;
create policy paper_trades_own on public.paper_trades
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

alter table public.paper_equity_history enable row level security;
drop policy if exists paper_equity_own on public.paper_equity_history;
create policy paper_equity_own on public.paper_equity_history
  for select using (
    exists (select 1 from public.paper_portfolios pf
            where pf.id = portfolio_id and pf.user_id = auth.uid())
  );
