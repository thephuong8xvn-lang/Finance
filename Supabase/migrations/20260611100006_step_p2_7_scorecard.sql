-- =====================================================================
-- STEP P2.7 — strategy_scorecard (§14.3) + refresh nightly
-- Chấm điểm chiến lược theo hiệu suất THỰC TẾ (signal_performance),
-- so với backtest để cảnh báo gap (backtest đẹp nhưng live kém).
-- =====================================================================

create table if not exists public.strategy_scorecard (
  strategy_id          uuid primary key references public.strategies (id) on delete cascade,
  live_win_rate        numeric,   -- % tín hiệu có return horizon 10 phiên > 0
  live_avg_return      numeric,   -- TB return_at_horizon_pct (horizon 10)
  backtest_win_rate    numeric,   -- win rate backtest mới nhất (đối chiếu)
  backtest_vs_live_gap numeric,   -- backtest_win_rate - live_win_rate (dương lớn = nghi overfit)
  total_signals        int,
  real_user_adoption   int,       -- số lệnh thật signal_based dùng chiến lược này
  rank                 int,
  updated_at           timestamptz not null default now()
);

comment on table public.strategy_scorecard is 'Bảng xếp hạng chiến lược theo hiệu suất thực tế. Refresh nightly.';

create or replace function public.refresh_strategy_scorecard()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  n int;
begin
  delete from public.strategy_scorecard where true;

  insert into public.strategy_scorecard (
    strategy_id, live_win_rate, live_avg_return, backtest_win_rate,
    backtest_vs_live_gap, total_signals, real_user_adoption, rank
  )
  select
    st.id,
    perf.live_win_rate,
    perf.live_avg_return,
    bt.win_rate_pct,
    case when bt.win_rate_pct is not null and perf.live_win_rate is not null
         then round(bt.win_rate_pct - perf.live_win_rate, 2) end,
    coalesce(sig.total_signals, 0),
    coalesce(adopt.n_trades, 0),
    row_number() over (order by perf.live_avg_return desc nulls last)
  from public.strategies st
  left join lateral (
    select
      round(avg(case when sp.return_at_horizon_pct > 0 then 100.0 else 0 end), 2) as live_win_rate,
      round(avg(sp.return_at_horizon_pct), 4) as live_avg_return
    from public.signal_performance sp
    where sp.strategy_id = st.id and sp.evaluation_horizon_days = 10
  ) perf on true
  left join public.backtest_results bt on bt.id = st.latest_backtest_id
  left join lateral (
    select count(*) as total_signals from public.signals s where s.strategy_id = st.id
  ) sig on true
  left join lateral (
    select count(*) as n_trades from public.trade_journal tj
    where tj.source_strategy_id = st.id and tj.entry_type = 'signal_based'
  ) adopt on true
  where st.status <> 'retired';

  get diagnostics n = row_count;
  return n;
end;
$$;

comment on function public.refresh_strategy_scorecard is 'Dựng lại strategy_scorecard (gọi cuối run EOD).';

alter table public.strategy_scorecard enable row level security;
drop policy if exists strategy_scorecard_select on public.strategy_scorecard;
create policy strategy_scorecard_select on public.strategy_scorecard
  for select using (auth.role() = 'authenticated');
drop policy if exists strategy_scorecard_modify on public.strategy_scorecard;
create policy strategy_scorecard_modify on public.strategy_scorecard
  for all using (public.auth_is_admin()) with check (public.auth_is_admin());
