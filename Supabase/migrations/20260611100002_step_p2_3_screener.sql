-- =====================================================================
-- STEP P2.3 — Screener: stock_snapshot + saved_screens + run_screener
-- Spec: 01-FUNCTIONAL-SPEC §7.2, §7.3. Layout §15.
-- =====================================================================

-- =====================================================================
-- stock_snapshot — mỗi mã 1 row: giá + chỉ báo + cơ bản mới nhất.
-- Là BẢNG denormalized, refresh bằng refresh_stock_snapshot() sau run EOD
-- (view join lateral 1500 mã quá chậm cho screener tương tác).
-- =====================================================================
create table if not exists public.stock_snapshot (
  symbol             text primary key references public.symbols (symbol) on delete cascade,
  company_name       text,
  exchange_code      text,
  sector_id          uuid,
  sector_name        text,
  date               date,                     -- phiên mới nhất
  close              numeric,                  -- giá thô (đồng)
  adj_close          numeric,
  change_pct         numeric,                  -- % so phiên trước
  volume             bigint,
  value              numeric,                  -- GTGD phiên (đồng)
  avg_value_20d      numeric,                  -- GTGD TB 20 phiên (đồng)
  market_cap         numeric,                  -- tỷ đồng
  -- chỉ báo mới nhất
  rsi14              numeric,
  ma20               numeric,
  ma50               numeric,
  ma200              numeric,
  vol_ma20           numeric,
  macd               numeric,
  macd_signal        numeric,
  atr14              numeric,
  bb_upper           numeric,
  bb_lower           numeric,
  -- cơ bản (quý mới nhất)
  fund_period        text,
  pe                 numeric,
  pb                 numeric,
  ps                 numeric,
  eps                numeric,
  roe                numeric,
  roa                numeric,
  debt_to_equity     numeric,
  gross_margin       numeric,
  net_margin         numeric,
  revenue_growth_yoy numeric,
  profit_growth_yoy  numeric,
  updated_at         timestamptz not null default now()
);

comment on table public.stock_snapshot is 'Snapshot mỗi mã 1 row cho screener. Refresh nightly bằng refresh_stock_snapshot().';

-- =====================================================================
-- refresh_stock_snapshot() — dựng lại snapshot từ các bảng nguồn
-- =====================================================================
create or replace function public.refresh_stock_snapshot()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.stock_snapshot where true;

  insert into public.stock_snapshot (
    symbol, company_name, exchange_code, sector_id, sector_name,
    date, close, adj_close, change_pct, volume, value, avg_value_20d, market_cap,
    rsi14, ma20, ma50, ma200, vol_ma20, macd, macd_signal, atr14, bb_upper, bb_lower,
    fund_period, pe, pb, ps, eps, roe, roa, debt_to_equity,
    gross_margin, net_margin, revenue_growth_yoy, profit_growth_yoy
  )
  select
    s.symbol,
    s.company_name,
    s.exchange_code,
    s.sector_id,
    sec.name_vi,
    p.date,
    p.close,
    p.adj_close,
    case when p2.close > 0 then round((p.close - p2.close) / p2.close * 100, 2) end,
    p.volume,
    p.value,
    v20.avg_value_20d,
    case when s.outstanding_shares is not null and p.close is not null
         then round(s.outstanding_shares * p.close / 1e9, 2) end,
    i.rsi14, i.ma20, i.ma50, i.ma200, i.vol_ma20,
    i.macd, i.macd_signal, i.atr14, i.bb_upper, i.bb_lower,
    f.period, f.pe, f.pb, f.ps, f.eps, f.roe, f.roa, f.debt_to_equity,
    f.gross_margin, f.net_margin, f.revenue_growth_yoy, f.profit_growth_yoy
  from public.symbols s
  left join public.sectors sec on sec.id = s.sector_id
  left join lateral (
    select date, close, adj_close, volume, value
    from public.price_history ph
    where ph.symbol = s.symbol
    order by date desc limit 1
  ) p on true
  left join lateral (
    select close
    from public.price_history ph
    where ph.symbol = s.symbol and ph.date < p.date
    order by date desc limit 1
  ) p2 on true
  left join lateral (
    select avg(value) as avg_value_20d
    from (
      select value from public.price_history ph
      where ph.symbol = s.symbol
      order by date desc limit 20
    ) t
  ) v20 on true
  left join lateral (
    select
      max(case when indicator_code = 'RSI14'       then value end) as rsi14,
      max(case when indicator_code = 'MA20'        then value end) as ma20,
      max(case when indicator_code = 'MA50'        then value end) as ma50,
      max(case when indicator_code = 'MA200'       then value end) as ma200,
      max(case when indicator_code = 'VOL_MA20'    then value end) as vol_ma20,
      max(case when indicator_code = 'MACD'        then value end) as macd,
      max(case when indicator_code = 'MACD_SIGNAL' then value end) as macd_signal,
      max(case when indicator_code = 'ATR14'       then value end) as atr14,
      max(case when indicator_code = 'BB_UPPER'    then value end) as bb_upper,
      max(case when indicator_code = 'BB_LOWER'    then value end) as bb_lower
    from public.indicators ind
    where ind.symbol = s.symbol
      and ind.date = (select max(date) from public.indicators i2 where i2.symbol = s.symbol)
  ) i on true
  left join lateral (
    select period, pe, pb, ps, eps, roe, roa, debt_to_equity,
           gross_margin, net_margin, revenue_growth_yoy, profit_growth_yoy
    from public.fundamentals f
    where f.symbol = s.symbol and f.period_type = 'quarter'
    order by period desc limit 1
  ) f on true
  where s.is_active = true;
end;
$$;

comment on function public.refresh_stock_snapshot is 'Dựng lại stock_snapshot (gọi cuối run EOD, sau indicators + fundamentals).';

-- =====================================================================
-- run_screener(criteria jsonb) — lọc stock_snapshot theo mảng điều kiện AND
-- criteria: {"conditions":[
--   {"field":"pe","op":"lt","value":15},
--   {"field":"roe","op":"gt","value":15},
--   {"field":"close","op":"gt","field_b":"ma50"},          -- so cột với cột
--   {"field":"market_cap","op":"between","value":[1000,50000]}
-- ]}
-- Field/op whitelist cứng — chống SQL injection.
-- =====================================================================
create or replace function public.run_screener(criteria jsonb)
returns setof public.stock_snapshot
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  cond jsonb;
  f text;
  fb text;
  op text;
  clause text := 'true';
  allowed_fields constant text[] := array[
    'exchange_code','sector_id','close','change_pct','volume','value','avg_value_20d','market_cap',
    'rsi14','ma20','ma50','ma200','vol_ma20','macd','macd_signal','atr14','bb_upper','bb_lower',
    'pe','pb','ps','eps','roe','roa','debt_to_equity','gross_margin','net_margin',
    'revenue_growth_yoy','profit_growth_yoy'
  ];
begin
  for cond in select * from jsonb_array_elements(coalesce(criteria->'conditions', '[]'::jsonb))
  loop
    f  := cond->>'field';
    fb := cond->>'field_b';
    op := cond->>'op';
    if f is null or not (f = any (allowed_fields)) then
      raise exception 'Trường không hợp lệ: %', f;
    end if;
    if fb is not null and not (fb = any (allowed_fields)) then
      raise exception 'Trường so sánh không hợp lệ: %', fb;
    end if;

    if op = 'between' then
      clause := clause || format(
        ' and %I between %L::numeric and %L::numeric',
        f, cond->'value'->>0, cond->'value'->>1
      );
    elsif op in ('gt','lt','gte','lte','eq') then
      clause := clause || format(
        ' and %I %s %s',
        f,
        case op when 'gt' then '>' when 'lt' then '<' when 'gte' then '>='
                when 'lte' then '<=' else '=' end,
        case
          when fb is not null then format('%I', fb)
          when f in ('exchange_code') then format('%L', cond->>'value')
          when f in ('sector_id') then format('%L::uuid', cond->>'value')
          else format('%L::numeric', cond->>'value')
        end
      );
    else
      raise exception 'Toán tử không hợp lệ: %', op;
    end if;
  end loop;

  return query execute
    'select * from public.stock_snapshot where ' || clause || ' order by value desc nulls last';
end;
$$;

comment on function public.run_screener is 'Bộ lọc cổ phiếu trên stock_snapshot. Điều kiện AND, field/op whitelist.';

-- =====================================================================
-- saved_screens — §7.3 (bộ lọc đã lưu của user)
-- =====================================================================
create table if not exists public.saved_screens (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id) on delete cascade,
  name          text not null,
  criteria_json jsonb not null default '{}'::jsonb,
  created_at    timestamptz not null default now()
);

create index if not exists idx_saved_screens_user on public.saved_screens (user_id);

-- =====================================================================
-- RLS
-- =====================================================================
alter table public.stock_snapshot enable row level security;
drop policy if exists stock_snapshot_select on public.stock_snapshot;
create policy stock_snapshot_select on public.stock_snapshot
  for select using (auth.role() = 'authenticated');
drop policy if exists stock_snapshot_modify on public.stock_snapshot;
create policy stock_snapshot_modify on public.stock_snapshot
  for all using (public.auth_is_admin()) with check (public.auth_is_admin());

alter table public.saved_screens enable row level security;
drop policy if exists saved_screens_own on public.saved_screens;
create policy saved_screens_own on public.saved_screens
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
