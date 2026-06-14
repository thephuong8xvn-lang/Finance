-- =====================================================================
-- STEP 1.9 — BÁO CÁO LỆNH & PHÂN TÍCH SAU GIAO DỊCH ⭐⭐ (TRỌNG TÂM)
-- Nền tảng tín hiệu chứng khoán VN — Phase 1
-- Tham chiếu: 01-FUNCTIONAL-SPEC §12 / §14.2 / 03-PHASE1-BUILD-BRIEF Step 1.9
--
-- - Lookup: mistake_catalog, strength_catalog (seed §12.4).
-- - Bảng trade_reports (§12.2) 1-1 với trade_journal.
-- - Bảng signal_performance (§14.2).
-- - Helpers: vnindex_return(from,to), update_signal_performance(signal_id).
-- - Function trung tâm: generate_trade_report(trade_id) — chạy qua trigger khi đóng lệnh.
--   (P&L sau phí+thuế 0.1%; vs_benchmark; vs_plan_json; mistakes/strengths;
--    discipline_score; lessons_text; đẩy signal_performance.)
-- =====================================================================

-- ---------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_type where typname='trade_outcome') then
    create type public.trade_outcome as enum ('win','loss','breakeven');
  end if;
  if not exists (select 1 from pg_type where typname='signal_accuracy') then
    create type public.signal_accuracy as enum ('accurate','partially','inaccurate');
  end if;
  if not exists (select 1 from pg_type where typname='report_generation_method') then
    create type public.report_generation_method as enum ('rule_based','rule_plus_llm');
  end if;
end
$$;

-- ---------------------------------------------------------------------
-- Lookup: mistake_catalog / strength_catalog (§12.4)
-- ---------------------------------------------------------------------
create table if not exists public.mistake_catalog (
  code     text primary key,
  label_vi text not null,
  detect_rule text
);
create table if not exists public.strength_catalog (
  code     text primary key,
  label_vi text not null,
  detect_rule text
);

insert into public.mistake_catalog(code,label_vi,detect_rule) values
 ('no_stop_loss','Không tuân thủ cắt lỗ','giá < planned_stop nhưng giữ tiếp'),
 ('cut_loss_late','Cắt lỗ trễ','exit_price < planned_stop đáng kể'),
 ('sold_too_early','Bán non','max_price_reached ≥ target nhưng bán sớm'),
 ('held_too_long','Giữ quá lâu','qua đỉnh rồi mới bán, lãi bốc hơi'),
 ('oversized_position','Vị thế quá lớn','rủi ro lệnh > risk_per_trade cho phép'),
 ('chased_price','Đua giá','vào trễ nhiều phiên, slippage cao'),
 ('fomo_entry','Vào theo FOMO','mua khi RSI quá mua / đang trần'),
 ('ignored_signal','Bỏ qua tín hiệu thoát','có sell signal nhưng không hành động'),
 ('revenge_trade','Giao dịch trả thù','vào ngay sau lệnh lỗ, conviction thấp'),
 ('against_trend','Ngược xu hướng','mua khi giá dưới MA200')
on conflict (code) do update set label_vi=excluded.label_vi, detect_rule=excluded.detect_rule;

insert into public.strength_catalog(code,label_vi,detect_rule) values
 ('respected_stop','Tuân thủ cắt lỗ','cắt đúng/quanh planned_stop'),
 ('let_winner_run','Để lãi chạy','giữ đến gần target'),
 ('good_entry_timing','Vào lệnh đúng thời điểm','vào sát tín hiệu, slippage thấp'),
 ('proper_sizing','Định cỡ vị thế hợp lý','đúng % rủi ro'),
 ('beat_benchmark','Vượt VN-Index','vs_benchmark_pct > 0'),
 ('followed_plan','Bám sát kế hoạch','discipline_score cao'),
 ('patient_entry','Kiên nhẫn chờ điểm vào','không đua giá')
on conflict (code) do update set label_vi=excluded.label_vi, detect_rule=excluded.detect_rule;

-- ---------------------------------------------------------------------
-- trade_reports — §12.2 (1-1 với trade_journal)
-- ---------------------------------------------------------------------
create table if not exists public.trade_reports (
  trade_id          uuid primary key references public.trade_journal (id) on delete cascade,
  user_id           uuid not null references auth.users (id) on delete cascade,
  net_pnl           numeric,
  net_pnl_pct       numeric,
  outcome           public.trade_outcome,
  holding_days      int,
  vs_benchmark_pct  numeric,
  vs_plan_json      jsonb,
  mistakes          text[] default array[]::text[],
  strengths         text[] default array[]::text[],
  lessons_text      text,
  signal_accuracy   public.signal_accuracy,
  discipline_score  int,
  generated_at      timestamptz not null default now(),
  generation_method public.report_generation_method not null default 'rule_based'
);

comment on table public.trade_reports is 'Báo cáo sau lệnh (1-1 trade_journal). Sinh bởi generate_trade_report() khi đóng lệnh.';
create index if not exists idx_trade_reports_user on public.trade_reports (user_id);

-- ---------------------------------------------------------------------
-- signal_performance — §14.2
-- ---------------------------------------------------------------------
create table if not exists public.signal_performance (
  id                       uuid primary key default gen_random_uuid(),
  signal_id                uuid not null references public.signals (id) on delete cascade,
  strategy_id              uuid references public.strategies (id) on delete set null,
  symbol                   text,
  evaluation_horizon_days  int not null default 10,
  return_at_horizon_pct    numeric,
  hit_target               boolean,
  hit_stop                 boolean,
  real_user_outcome_pct    numeric,   -- kết quả thực tế TB từ trade_journal signal_based
  evaluated_at             timestamptz not null default now(),
  unique (signal_id, evaluation_horizon_days)
);

comment on table public.signal_performance is 'Hiệu suất thực tế của tín hiệu (lý thuyết theo horizon + kết quả người dùng thật).';
create index if not exists idx_sigperf_strategy on public.signal_performance (strategy_id);

-- ---------------------------------------------------------------------
-- Helper: vnindex_return(from_date, to_date) — §3
-- ---------------------------------------------------------------------
create or replace function public.vnindex_return(from_date date, to_date date)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select case when c_from is null or c_to is null or c_from = 0 then null
              else round((c_to / c_from - 1) * 100, 4) end
  from
    (select close c_from from public.index_history
       where index_code='VNINDEX' and date <= from_date order by date desc limit 1) a,
    (select close c_to   from public.index_history
       where index_code='VNINDEX' and date <= to_date   order by date desc limit 1) b;
$$;

-- ---------------------------------------------------------------------
-- update_signal_performance(signal_id) — §3 / §14.2
-- Đánh giá lý thuyết theo horizon 10 phiên + gom kết quả người dùng thật.
-- ---------------------------------------------------------------------
create or replace function public.update_signal_performance(p_signal_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  s            record;
  v_close_h    numeric;
  v_max_high   numeric;
  v_min_low    numeric;
  v_ret        numeric;
  v_user_pct   numeric;
  v_horizon    int := 10;
begin
  select * into s from public.signals where id = p_signal_id;
  if not found then return; end if;

  with fwd as (
    select date, high, low, close
    from public.price_history
    where symbol = s.symbol and date > s.trigger_date
    order by date asc
    limit 10
  )
  select (select close from fwd order by date desc limit 1),
         max(high), min(low)
    into v_close_h, v_max_high, v_min_low
  from fwd;

  if v_close_h is not null and s.price_at_signal is not null and s.price_at_signal <> 0 then
    v_ret := round((v_close_h / s.price_at_signal - 1) * 100, 4);
  end if;

  -- kết quả thực tế TB từ các lệnh signal_based dùng tín hiệu này
  select round(avg(r.net_pnl_pct), 4) into v_user_pct
  from public.trade_reports r
  join public.trade_journal j on j.id = r.trade_id
  where j.source_signal_id = p_signal_id;

  insert into public.signal_performance(
    signal_id, strategy_id, symbol, evaluation_horizon_days,
    return_at_horizon_pct, hit_target, hit_stop, real_user_outcome_pct, evaluated_at)
  values (
    p_signal_id, s.strategy_id, s.symbol, v_horizon,
    v_ret,
    case when s.suggested_target is not null and v_max_high is not null then v_max_high >= s.suggested_target else null end,
    case when s.suggested_stop_loss is not null and v_min_low is not null then v_min_low <= s.suggested_stop_loss else null end,
    v_user_pct, now())
  on conflict (signal_id, evaluation_horizon_days) do update set
    return_at_horizon_pct = excluded.return_at_horizon_pct,
    hit_target            = excluded.hit_target,
    hit_stop              = excluded.hit_stop,
    real_user_outcome_pct = excluded.real_user_outcome_pct,
    evaluated_at          = now();
end;
$$;

-- ---------------------------------------------------------------------
-- generate_trade_report(trade_id) — TRỌNG TÂM (§12.6)
-- ---------------------------------------------------------------------
create or replace function public.generate_trade_report(p_trade_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  t            record;
  prof         record;
  sig          record;
  v_gross      numeric;
  v_fees       numeric;
  v_net        numeric;
  v_cost       numeric;
  v_net_pct    numeric;
  v_outcome    public.trade_outcome;
  v_hold       int;
  v_bench      numeric;
  v_vs_bench   numeric;
  v_min_low    numeric;
  v_max_high   numeric;
  v_peak_pct   numeric;
  v_rsi_entry  numeric;
  v_ma200_entry numeric;
  v_ce_entry   numeric;
  v_close_entry numeric;
  v_evs_days   int;
  v_slip_pct   numeric;
  v_left_pct   numeric := 0;
  v_extra_pct  numeric := 0;
  v_risk_amt   numeric;
  v_allowed    numeric;
  -- cờ lỗi
  m_no_stop boolean := false; m_cut_late boolean := false; m_sold_early boolean := false;
  m_held_long boolean := false; m_oversized boolean := false; m_chased boolean := false;
  m_fomo boolean := false; m_ignored boolean := false; m_revenge boolean := false;
  m_against boolean := false;
  -- cờ điểm tốt
  s_resp_stop boolean := false; s_let_run boolean := false; s_good_timing boolean := false;
  s_proper boolean := false; s_beat boolean := false; s_followed boolean := false; s_patient boolean := false;
  v_mistakes text[] := array[]::text[];
  v_strengths text[] := array[]::text[];
  v_discipline int := 100;
  v_verdict text := 'as_planned';
  v_accuracy public.signal_accuracy;
  v_lessons text := '';
  v_vs_plan jsonb;
begin
  select * into t from public.trade_journal where id = p_trade_id;
  if not found or t.status <> 'closed' then return; end if;

  select default_capital, risk_per_trade_pct into prof from public.profiles where id = t.user_id;

  -- 1) P&L sau phí mua + phí bán + thuế bán 0.1%
  v_gross := (t.exit_price - t.entry_price) * t.quantity;
  v_fees  := coalesce(t.entry_fee,0) + coalesce(t.exit_fee,0) + coalesce(t.sell_tax,0);
  v_net   := v_gross - coalesce(t.exit_fee,0) - coalesce(t.sell_tax,0);   -- entry_fee đã trong cost
  v_cost  := t.entry_price * t.quantity + coalesce(t.entry_fee,0);
  v_net   := v_net - coalesce(t.entry_fee,0);                              -- = gross - tất cả phí
  v_net_pct := round(v_net / nullif(v_cost,0) * 100, 4);
  v_outcome := case when v_net > 0 then 'win' when v_net < 0 then 'loss' else 'breakeven' end;
  v_hold := t.exit_date - t.entry_date;

  -- 2) so VN-Index cùng kỳ
  v_bench := public.vnindex_return(t.entry_date, t.exit_date);
  if v_bench is not null then v_vs_bench := round(v_net_pct - v_bench, 4); end if;

  -- dữ liệu giá trong kỳ nắm giữ
  select min(low), max(high) into v_min_low, v_max_high
  from public.price_history
  where symbol = t.symbol and date between t.entry_date and t.exit_date;
  if v_max_high is not null then
    v_peak_pct := round((v_max_high - t.entry_price)/t.entry_price*100, 4);
  end if;

  -- chỉ báo tại phiên vào lệnh
  select value into v_rsi_entry from public.indicators
    where symbol=t.symbol and indicator_code='RSI14' and date<=t.entry_date order by date desc limit 1;
  select value into v_ma200_entry from public.indicators
    where symbol=t.symbol and indicator_code='MA200' and date<=t.entry_date order by date desc limit 1;
  select value into v_ce_entry from public.indicators
    where symbol=t.symbol and indicator_code='CE' and date=t.entry_date limit 1;
  select close into v_close_entry from public.price_history
    where symbol=t.symbol and date<=t.entry_date order by date desc limit 1;

  -- tín hiệu nguồn (nếu có)
  if t.source_signal_id is not null then
    select * into sig from public.signals where id = t.source_signal_id;
    if found then
      v_evs_days := t.entry_date - sig.trigger_date;
      if sig.price_at_signal is not null and sig.price_at_signal <> 0 then
        v_slip_pct := round((t.entry_price - sig.price_at_signal)/sig.price_at_signal*100, 4);
      end if;
    end if;
  end if;

  -- 3+4) vs_plan + cờ lỗi/điểm tốt
  -- STOP
  if t.planned_stop_loss is not null then
    if t.exit_price < t.planned_stop_loss then
      v_extra_pct := round((t.exit_price - t.planned_stop_loss)/t.planned_stop_loss*100, 4);
      if (t.planned_stop_loss - t.exit_price)/t.planned_stop_loss >= 0.03 then
        m_cut_late := true;
      else
        m_no_stop := true;
      end if;
    else
      s_resp_stop := true;
    end if;
  end if;

  -- TARGET
  if t.planned_target is not null and v_max_high is not null then
    if v_max_high > t.exit_price then
      v_left_pct := round((v_max_high - t.exit_price)/t.exit_price*100, 4);
    end if;
    if v_max_high >= t.planned_target and t.exit_price < t.planned_target
       and coalesce(t.exit_reason::text,'') <> 'hit_target' and v_left_pct > 5 then
      m_sold_early := true;
    end if;
    if t.exit_price >= t.planned_target * 0.98 then
      s_let_run := true;
    end if;
  end if;

  -- HELD TOO LONG: đỉnh ≥10% nhưng trả lại ≥10 điểm %
  if v_peak_pct is not null and v_peak_pct >= 10 and (v_peak_pct - v_net_pct) >= 10 and not m_sold_early then
    m_held_long := true;
  end if;

  -- OVERSIZED: rủi ro lệnh > vốn×risk_per_trade%
  if t.planned_stop_loss is not null and prof.default_capital is not null then
    v_risk_amt := (t.entry_price - t.planned_stop_loss) * t.quantity;
    v_allowed  := prof.default_capital * coalesce(prof.risk_per_trade_pct,2)/100;
    if v_risk_amt > v_allowed then m_oversized := true; else s_proper := true; end if;
  end if;

  -- CHASED / FOMO / AGAINST TREND
  if v_evs_days is not null and v_evs_days >= 3 and coalesce(v_slip_pct,0) > 1 then m_chased := true; end if;
  if coalesce(v_rsi_entry,0) >= 70 or coalesce(v_ce_entry,0) = 1 then m_fomo := true; end if;
  if v_close_entry is not null and v_ma200_entry is not null and v_close_entry < v_ma200_entry then
    m_against := true;
  end if;

  -- IGNORED SIGNAL: có tín hiệu thoát trong kỳ nhưng không thoát theo tín hiệu
  if exists (
      select 1 from public.signals
      where symbol=t.symbol and signal_type in ('sell','take_profit','stop_loss')
        and trigger_date between t.entry_date and t.exit_date
     ) and coalesce(t.exit_reason::text,'') <> 'signal_exit' then
    m_ignored := true;
  end if;

  -- REVENGE: lệnh trước lỗ, vào trong 3 ngày, conviction thấp
  if coalesce(t.conviction, 5) <= 2 then
    if exists (
      select 1 from public.trade_reports r
      join public.trade_journal j on j.id = r.trade_id
      where j.user_id = t.user_id and j.id <> t.id and r.outcome='loss'
        and j.exit_date is not null and (t.entry_date - j.exit_date) between 0 and 3
    ) then m_revenge := true; end if;
  end if;

  -- STRENGTHS bổ sung
  if v_vs_bench is not null and v_vs_bench > 0 then s_beat := true; end if;
  if t.source_signal_id is not null and coalesce(v_evs_days,99) <= 1 and abs(coalesce(v_slip_pct,0)) < 0.5 then
    s_good_timing := true;
  end if;
  s_patient := not m_chased and not m_fomo;

  -- 5) discipline_score (§12.5)
  if m_no_stop or m_cut_late then v_discipline := v_discipline - 30; end if;
  if v_left_pct > 15 then v_discipline := v_discipline - 20; end if;
  if m_oversized then v_discipline := v_discipline - 15; end if;
  if m_chased or m_fomo then v_discipline := v_discipline - 15; end if;
  if m_held_long then v_discipline := v_discipline - 10; end if;
  if m_ignored then v_discipline := v_discipline - 10; end if;
  v_discipline := greatest(0, least(100, v_discipline));
  if v_discipline >= 80 then s_followed := true; end if;

  -- gom mảng
  if m_no_stop then v_mistakes := array_append(v_mistakes, 'no_stop_loss'); end if;
  if m_cut_late then v_mistakes := array_append(v_mistakes, 'cut_loss_late'); end if;
  if m_sold_early then v_mistakes := array_append(v_mistakes, 'sold_too_early'); end if;
  if m_held_long then v_mistakes := array_append(v_mistakes, 'held_too_long'); end if;
  if m_oversized then v_mistakes := array_append(v_mistakes, 'oversized_position'); end if;
  if m_chased then v_mistakes := array_append(v_mistakes, 'chased_price'); end if;
  if m_fomo then v_mistakes := array_append(v_mistakes, 'fomo_entry'); end if;
  if m_ignored then v_mistakes := array_append(v_mistakes, 'ignored_signal'); end if;
  if m_revenge then v_mistakes := array_append(v_mistakes, 'revenge_trade'); end if;
  if m_against then v_mistakes := array_append(v_mistakes, 'against_trend'); end if;

  if s_resp_stop then v_strengths := array_append(v_strengths, 'respected_stop'); end if;
  if s_let_run then v_strengths := array_append(v_strengths, 'let_winner_run'); end if;
  if s_good_timing then v_strengths := array_append(v_strengths, 'good_entry_timing'); end if;
  if s_proper then v_strengths := array_append(v_strengths, 'proper_sizing'); end if;
  if s_beat then v_strengths := array_append(v_strengths, 'beat_benchmark'); end if;
  if s_followed then v_strengths := array_append(v_strengths, 'followed_plan'); end if;
  if s_patient then v_strengths := array_append(v_strengths, 'patient_entry'); end if;

  -- verdict cho holding
  if m_sold_early then v_verdict := 'sold_too_early';
  elsif m_held_long then v_verdict := 'held_too_long';
  elsif m_cut_late then v_verdict := 'cut_loss_late';
  end if;

  v_vs_plan := jsonb_build_object(
    'stop_loss', jsonb_build_object(
      'planned', t.planned_stop_loss, 'actual_exit', t.exit_price,
      'respected', not (m_no_stop or m_cut_late), 'extra_loss_pct', v_extra_pct),
    'target', jsonb_build_object(
      'planned', t.planned_target, 'max_price_reached', v_max_high,
      'actual_exit', t.exit_price, 'left_on_table_pct', v_left_pct),
    'timing', jsonb_build_object(
      'entry_vs_signal_days', v_evs_days, 'entry_slippage_pct', v_slip_pct),
    'holding', jsonb_build_object(
      'actual_days', v_hold, 'verdict', v_verdict)
  );

  -- 6) lessons_text (template)
  v_lessons := format('Lệnh %s: %s %s đ (%s%%), giữ %s ngày',
    t.symbol,
    case v_outcome when 'win' then 'LÃI' when 'loss' then 'LỖ' else 'HÒA' end,
    to_char(round(v_net), 'FM999G999G999'), to_char(v_net_pct,'FM990.00'), v_hold);
  if v_vs_bench is not null then
    v_lessons := v_lessons || format(' — so VN-Index %s%%.', to_char(v_vs_bench,'FMS990.00'));
  else
    v_lessons := v_lessons || '.';
  end if;
  if m_cut_late then
    v_lessons := v_lessons || format(' Bạn để giá thủng cắt lỗ %s và thoát ở %s (lỗ thêm %s%%) — tuân thủ cắt lỗ đúng mức.',
      to_char(t.planned_stop_loss,'FM999G999G999'), to_char(t.exit_price,'FM999G999G999'), to_char(v_extra_pct,'FM990.00'));
  end if;
  if m_no_stop then
    v_lessons := v_lessons || format(' Giá đã thủng mức cắt lỗ %s nhưng lệnh vẫn giữ — lần sau cắt đúng kế hoạch.',
      to_char(t.planned_stop_loss,'FM999G999G999'));
  end if;
  if m_sold_early then
    v_lessons := v_lessons || format(' Bạn bán ở %s trong khi mục tiêu %s và giá chạm %s — bán non bỏ lỡ %s%%. Lần sau bám target hoặc trailing stop.',
      to_char(t.exit_price,'FM999G999G999'), to_char(t.planned_target,'FM999G999G999'),
      to_char(v_max_high,'FM999G999G999'), to_char(v_left_pct,'FM990.00'));
  end if;
  if m_held_long then
    v_lessons := v_lessons || format(' Lãi đỉnh ~%s%% đã bốc hơi còn %s%% — cân nhắc chốt sớm khi xu hướng đảo.',
      to_char(v_peak_pct,'FM990.00'), to_char(v_net_pct,'FM990.00'));
  end if;
  if m_chased then
    v_lessons := v_lessons || format(' Vào trễ %s phiên so tín hiệu, trượt giá %s%% — tránh đua giá.',
      v_evs_days, to_char(v_slip_pct,'FM990.00'));
  end if;
  if m_fomo then v_lessons := v_lessons || ' Vào khi RSI quá mua/đang trần (FOMO) — chờ điểm vào tốt hơn.'; end if;
  if m_against then v_lessons := v_lessons || ' Mua khi giá dưới MA200 (ngược xu hướng dài hạn).'; end if;
  if m_oversized then v_lessons := v_lessons || ' Vị thế lớn hơn mức rủi ro cho phép — giảm khối lượng.'; end if;
  if s_resp_stop then v_lessons := v_lessons || ' Điểm tốt: tuân thủ cắt lỗ.'; end if;
  if s_let_run then v_lessons := v_lessons || ' Điểm tốt: để lãi chạy đến mục tiêu.'; end if;
  if s_beat then v_lessons := v_lessons || ' Điểm tốt: vượt VN-Index.'; end if;
  v_lessons := v_lessons || format(' Điểm kỷ luật: %s/100.', v_discipline);

  -- 7) signal_accuracy (nếu signal_based)
  if t.entry_type = 'signal_based' and t.source_signal_id is not null then
    v_accuracy := case v_outcome when 'win' then 'accurate'::public.signal_accuracy
                                 when 'breakeven' then 'partially'::public.signal_accuracy
                                 else 'inaccurate'::public.signal_accuracy end;
  end if;

  -- upsert trade_reports
  insert into public.trade_reports(
    trade_id, user_id, net_pnl, net_pnl_pct, outcome, holding_days,
    vs_benchmark_pct, vs_plan_json, mistakes, strengths, lessons_text,
    signal_accuracy, discipline_score, generated_at, generation_method)
  values (
    t.id, t.user_id, round(v_net), v_net_pct, v_outcome, v_hold,
    v_vs_bench, v_vs_plan, v_mistakes, v_strengths, v_lessons,
    v_accuracy, v_discipline, now(), 'rule_based')
  on conflict (trade_id) do update set
    net_pnl=excluded.net_pnl, net_pnl_pct=excluded.net_pnl_pct, outcome=excluded.outcome,
    holding_days=excluded.holding_days, vs_benchmark_pct=excluded.vs_benchmark_pct,
    vs_plan_json=excluded.vs_plan_json, mistakes=excluded.mistakes, strengths=excluded.strengths,
    lessons_text=excluded.lessons_text, signal_accuracy=excluded.signal_accuracy,
    discipline_score=excluded.discipline_score, generated_at=now(), generation_method='rule_based';

  -- đẩy signal_performance
  if t.entry_type = 'signal_based' and t.source_signal_id is not null then
    perform public.update_signal_performance(t.source_signal_id);
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- Trigger: sinh báo cáo khi lệnh chuyển sang closed
-- ---------------------------------------------------------------------
create or replace function public.on_trade_closed()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'closed'
     and (tg_op = 'INSERT' or old.status is distinct from 'closed') then
    perform public.generate_trade_report(new.id);
  end if;
  return new;
end;
$$;

drop trigger if exists trg_on_trade_closed on public.trade_journal;
create trigger trg_on_trade_closed
  after insert or update on public.trade_journal
  for each row execute function public.on_trade_closed();

-- ---------------------------------------------------------------------
-- RLS — trade_reports cá nhân; signal_performance đọc công khai (authenticated)
-- ---------------------------------------------------------------------
alter table public.trade_reports enable row level security;
drop policy if exists trade_reports_own on public.trade_reports;
create policy trade_reports_own on public.trade_reports
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- catalog: đọc công khai cho authenticated, ghi admin
alter table public.mistake_catalog enable row level security;
drop policy if exists mistake_catalog_select on public.mistake_catalog;
create policy mistake_catalog_select on public.mistake_catalog for select using (auth.role()='authenticated');
drop policy if exists mistake_catalog_modify on public.mistake_catalog;
create policy mistake_catalog_modify on public.mistake_catalog for all using (public.auth_is_admin()) with check (public.auth_is_admin());

alter table public.strength_catalog enable row level security;
drop policy if exists strength_catalog_select on public.strength_catalog;
create policy strength_catalog_select on public.strength_catalog for select using (auth.role()='authenticated');
drop policy if exists strength_catalog_modify on public.strength_catalog;
create policy strength_catalog_modify on public.strength_catalog for all using (public.auth_is_admin()) with check (public.auth_is_admin());

-- signal_performance: thị trường (tổng hợp ẩn danh) → đọc authenticated, ghi admin/service_role
alter table public.signal_performance enable row level security;
drop policy if exists signal_performance_select on public.signal_performance;
create policy signal_performance_select on public.signal_performance for select using (auth.role()='authenticated');
drop policy if exists signal_performance_modify on public.signal_performance;
create policy signal_performance_modify on public.signal_performance for all using (public.auth_is_admin()) with check (public.auth_is_admin());
