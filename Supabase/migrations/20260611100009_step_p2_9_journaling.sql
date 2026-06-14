-- =====================================================================
-- STEP P2.9 — Sổ tay giao dịch (journaling) + tâm lý
-- journal_entries: ghi chú tự do theo ngày, gắn lệnh tùy chọn, kèm mood.
-- RLS cá nhân. mood_stats() phục vụ thống kê tâm lý ở /reports.
-- =====================================================================

create table if not exists public.journal_entries (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  entry_date  date not null default current_date,
  trade_id    uuid references public.trade_journal (id) on delete set null,
  mood        text not null check (mood in ('confident','neutral','anxious','fomo','fearful','frustrated')),
  content     text not null default '',
  tags        text[] not null default array[]::text[],
  created_at  timestamptz not null default now()
);

comment on table public.journal_entries is 'Sổ tay giao dịch: ghi chú + tâm trạng theo ngày, gắn lệnh tùy chọn. RLS cá nhân.';

create index if not exists idx_journal_entries_user_date on public.journal_entries (user_id, entry_date desc);
create index if not exists idx_journal_entries_trade on public.journal_entries (trade_id);

alter table public.journal_entries enable row level security;
drop policy if exists journal_entries_own on public.journal_entries;
create policy journal_entries_own on public.journal_entries
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- =====================================================================
-- mood_stats() — phân bố tâm trạng + win rate theo mood lúc vào lệnh.
-- "Lúc vào lệnh": entry gắn trade_id, đối chiếu outcome từ trade_reports.
-- =====================================================================
create or replace function public.mood_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_distribution jsonb;
  v_by_mood jsonb;
begin
  -- phân bố mood trên mọi entry
  select coalesce(jsonb_agg(jsonb_build_object('mood', mood, 'count', cnt) order by cnt desc), '[]'::jsonb)
    into v_distribution
  from (
    select mood, count(*) as cnt
    from public.journal_entries
    where user_id = auth.uid()
    group by mood
  ) t;

  -- win rate theo mood lúc vào lệnh (entry có trade_id đã đóng)
  select coalesce(jsonb_agg(jsonb_build_object(
           'mood', mood, 'trades', n, 'win_rate', wr, 'avg_pnl_pct', ap) order by n desc), '[]'::jsonb)
    into v_by_mood
  from (
    select je.mood,
           count(*) as n,
           round(avg(case when tr.outcome = 'win' then 100.0 else 0 end), 1) as wr,
           round(avg(tr.net_pnl_pct), 2) as ap
    from public.journal_entries je
    join public.trade_reports tr on tr.trade_id = je.trade_id
    where je.user_id = auth.uid() and je.trade_id is not null
    group by je.mood
  ) t;

  return jsonb_build_object('distribution', v_distribution, 'by_mood', v_by_mood);
end;
$$;
