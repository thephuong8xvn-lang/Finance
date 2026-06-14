-- =====================================================================
-- STEP P2.8 — Báo cáo định kỳ + thống kê hành vi (spec §12.7)
-- =====================================================================

create table if not exists public.trade_periodic_reports (
  id                    uuid primary key default gen_random_uuid(),
  user_id               uuid not null references auth.users (id) on delete cascade,
  period_type           text not null check (period_type in ('week','month')),
  period                text not null,            -- '2026-W24' / '2026-06'
  total_trades          int,
  win_rate              numeric,
  avg_pnl_pct           numeric,
  total_pnl             numeric,
  best_trade_id         uuid references public.trade_journal (id) on delete set null,
  worst_trade_id        uuid references public.trade_journal (id) on delete set null,
  top_mistakes          text[] default array[]::text[],
  top_strengths         text[] default array[]::text[],
  avg_discipline_score  numeric,
  vs_benchmark_pct      numeric,                  -- alpha TB so VN-Index
  generated_at          timestamptz not null default now(),
  unique (user_id, period_type, period)
);

comment on table public.trade_periodic_reports is 'Báo cáo tổng hợp tuần/tháng từ trade_reports. Sinh bởi generate_periodic_report().';

-- =====================================================================
-- generate_periodic_report(user, period_type, period)
-- period: 'YYYY-Wnn' (tuần ISO) hoặc 'YYYY-MM' (tháng) — lọc theo exit_date.
-- =====================================================================
create or replace function public.generate_periodic_report(
  p_user_id     uuid,
  p_period_type text,
  p_period      text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  d_from date;
  d_to   date;
  result record;
  v_best  uuid;
  v_worst uuid;
  v_mistakes  text[];
  v_strengths text[];
begin
  if p_period_type = 'month' then
    d_from := to_date(p_period || '-01', 'YYYY-MM-DD');
    d_to   := (d_from + interval '1 month' - interval '1 day')::date;
  elsif p_period_type = 'week' then
    d_from := to_date(substring(p_period from 1 for 4) || '-' || substring(p_period from 7), 'IYYY-IW');
    d_to   := d_from + 6;
  else
    raise exception 'period_type phải là week/month';
  end if;

  select count(*)                                   as n,
         round(avg(case when tr.outcome = 'win' then 100.0 else 0 end), 2) as win_rate,
         round(avg(tr.net_pnl_pct), 4)              as avg_pnl_pct,
         round(sum(tr.net_pnl), 0)                  as total_pnl,
         round(avg(tr.discipline_score), 1)         as avg_disc,
         round(avg(tr.vs_benchmark_pct), 4)         as vs_bench
    into result
  from public.trade_reports tr
  join public.trade_journal tj on tj.id = tr.trade_id
  where tr.user_id = p_user_id
    and tj.exit_date between d_from and d_to;

  if result.n = 0 then
    return jsonb_build_object('ok', false, 'error', 'Không có lệnh đóng trong kỳ.');
  end if;

  select tr.trade_id into v_best
  from public.trade_reports tr join public.trade_journal tj on tj.id = tr.trade_id
  where tr.user_id = p_user_id and tj.exit_date between d_from and d_to
  order by tr.net_pnl_pct desc nulls last limit 1;

  select tr.trade_id into v_worst
  from public.trade_reports tr join public.trade_journal tj on tj.id = tr.trade_id
  where tr.user_id = p_user_id and tj.exit_date between d_from and d_to
  order by tr.net_pnl_pct asc nulls last limit 1;

  select coalesce(array_agg(code order by cnt desc), array[]::text[]) into v_mistakes
  from (
    select m as code, count(*) as cnt
    from public.trade_reports tr
    join public.trade_journal tj on tj.id = tr.trade_id,
         unnest(tr.mistakes) m
    where tr.user_id = p_user_id and tj.exit_date between d_from and d_to
    group by m order by cnt desc limit 3
  ) t;

  select coalesce(array_agg(code order by cnt desc), array[]::text[]) into v_strengths
  from (
    select s as code, count(*) as cnt
    from public.trade_reports tr
    join public.trade_journal tj on tj.id = tr.trade_id,
         unnest(tr.strengths) s
    where tr.user_id = p_user_id and tj.exit_date between d_from and d_to
    group by s order by cnt desc limit 3
  ) t;

  insert into public.trade_periodic_reports (
    user_id, period_type, period, total_trades, win_rate, avg_pnl_pct,
    total_pnl, best_trade_id, worst_trade_id, top_mistakes, top_strengths,
    avg_discipline_score, vs_benchmark_pct
  ) values (
    p_user_id, p_period_type, p_period, result.n, result.win_rate, result.avg_pnl_pct,
    result.total_pnl, v_best, v_worst, v_mistakes, v_strengths,
    result.avg_disc, result.vs_bench
  )
  on conflict (user_id, period_type, period) do update set
    total_trades = excluded.total_trades, win_rate = excluded.win_rate,
    avg_pnl_pct = excluded.avg_pnl_pct, total_pnl = excluded.total_pnl,
    best_trade_id = excluded.best_trade_id, worst_trade_id = excluded.worst_trade_id,
    top_mistakes = excluded.top_mistakes, top_strengths = excluded.top_strengths,
    avg_discipline_score = excluded.avg_discipline_score,
    vs_benchmark_pct = excluded.vs_benchmark_pct, generated_at = now();

  return jsonb_build_object('ok', true, 'trades', result.n, 'win_rate', result.win_rate,
                            'total_pnl', result.total_pnl);
end;
$$;

-- =====================================================================
-- generate_all_periodic_reports(period_type, period) — chạy cho mọi user
-- có lệnh đóng trong kỳ (service_role/pg_cron gọi).
-- =====================================================================
create or replace function public.generate_all_periodic_reports(
  p_period_type text,
  p_period      text
) returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  u record;
  n int := 0;
begin
  for u in select distinct tr.user_id from public.trade_reports tr loop
    perform public.generate_periodic_report(u.user_id, p_period_type, p_period);
    n := n + 1;
  end loop;
  return n;
end;
$$;

-- =====================================================================
-- Thống kê hành vi cho /reports (function trả jsonb cho user hiện tại)
-- =====================================================================
create or replace function public.behavior_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_mistakes jsonb;
  v_strengths jsonb;
  v_conviction jsonb;
  v_by_strategy jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object('code', code, 'count', cnt) order by cnt desc), '[]'::jsonb)
    into v_mistakes
  from (
    select m as code, count(*) as cnt
    from public.trade_reports tr, unnest(tr.mistakes) m
    where tr.user_id = auth.uid() group by m
  ) t;

  select coalesce(jsonb_agg(jsonb_build_object('code', code, 'count', cnt) order by cnt desc), '[]'::jsonb)
    into v_strengths
  from (
    select s as code, count(*) as cnt
    from public.trade_reports tr, unnest(tr.strengths) s
    where tr.user_id = auth.uid() group by s
  ) t;

  select coalesce(jsonb_agg(jsonb_build_object(
           'conviction', conviction, 'trades', n, 'win_rate', wr) order by conviction), '[]'::jsonb)
    into v_conviction
  from (
    select tj.conviction, count(*) as n,
           round(avg(case when tr.outcome = 'win' then 100.0 else 0 end), 1) as wr
    from public.trade_reports tr join public.trade_journal tj on tj.id = tr.trade_id
    where tr.user_id = auth.uid() and tj.conviction is not null
    group by tj.conviction
  ) t;

  select coalesce(jsonb_agg(jsonb_build_object(
           'strategy', name, 'trades', n, 'win_rate', wr, 'avg_pnl_pct', ap) order by n desc), '[]'::jsonb)
    into v_by_strategy
  from (
    select coalesce(st.name, 'Tự quyết') as name, count(*) as n,
           round(avg(case when tr.outcome = 'win' then 100.0 else 0 end), 1) as wr,
           round(avg(tr.net_pnl_pct), 2) as ap
    from public.trade_reports tr
    join public.trade_journal tj on tj.id = tr.trade_id
    left join public.strategies st on st.id = tj.source_strategy_id
    where tr.user_id = auth.uid()
    group by st.name
  ) t;

  return jsonb_build_object(
    'mistakes', v_mistakes, 'strengths', v_strengths,
    'by_conviction', v_conviction, 'by_strategy', v_by_strategy
  );
end;
$$;

-- RLS
alter table public.trade_periodic_reports enable row level security;
drop policy if exists periodic_reports_own on public.trade_periodic_reports;
create policy periodic_reports_own on public.trade_periodic_reports
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
