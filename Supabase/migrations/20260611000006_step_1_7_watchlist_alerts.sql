-- =====================================================================
-- STEP 1.7 — WATCHLIST & CẢNH BÁO
-- Nền tảng tín hiệu chứng khoán VN — Phase 1
-- Tham chiếu: 01-FUNCTIONAL-SPEC §10 / 03-PHASE1-BUILD-BRIEF Step 1.7
--
-- Bảng cá nhân: watchlist, alert_rules, alerts_triggered.
-- RLS: FOR ALL USING (user_id = auth.uid()) — chỉ chủ sở hữu đọc/ghi.
-- Job Python quét rule sau phiên → tạo alerts_triggered (ghi bằng service_role,
--   nhưng vẫn set đúng user_id chủ rule). Edge Function gửi email.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Enum scope cảnh báo
-- ---------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_type where typname='alert_scope') then
    create type public.alert_scope as enum ('symbol','strategy','watchlist');
  end if;
end
$$;

-- ---------------------------------------------------------------------
-- watchlist — (user_id, symbol)
-- ---------------------------------------------------------------------
create table if not exists public.watchlist (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  symbol     text not null references public.symbols (symbol) on delete cascade,
  note       text,
  created_at timestamptz not null default now(),
  unique (user_id, symbol)
);

comment on table public.watchlist is 'Danh mục theo dõi của người dùng. RLS theo user_id.';
create index if not exists idx_watchlist_user on public.watchlist (user_id);

-- ---------------------------------------------------------------------
-- alert_rules — §10.2
-- ---------------------------------------------------------------------
create table if not exists public.alert_rules (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references auth.users (id) on delete cascade,
  name              text not null,
  scope             public.alert_scope not null default 'symbol',
  symbol            text references public.symbols (symbol) on delete cascade,   -- null nếu scope khác
  strategy_id       uuid references public.strategies (id) on delete cascade,    -- null nếu không theo chiến lược
  condition_json    jsonb not null,          -- điều kiện (xem §10.2)
  channels          text[] not null default array['in_app'],   -- in_app / email
  is_active         boolean not null default true,
  cooldown_hours    int not null default 24,  -- tránh spam
  last_triggered_at timestamptz,
  created_at        timestamptz not null default now(),

  constraint alert_rules_cooldown_nonneg check (cooldown_hours >= 0)
);

comment on table public.alert_rules is 'Quy tắc cảnh báo của người dùng (giá/chỉ báo/giao cắt/đột biến KL/tín hiệu chiến lược).';
create index if not exists idx_alert_rules_user   on public.alert_rules (user_id);
create index if not exists idx_alert_rules_active on public.alert_rules (is_active) where is_active;
create index if not exists idx_alert_rules_symbol on public.alert_rules (symbol);

-- ---------------------------------------------------------------------
-- alerts_triggered — §10.3
-- ---------------------------------------------------------------------
create table if not exists public.alerts_triggered (
  id               uuid primary key default gen_random_uuid(),
  rule_id          uuid not null references public.alert_rules (id) on delete cascade,
  user_id          uuid not null references auth.users (id) on delete cascade,  -- denormalized cho RLS nhanh
  symbol           text references public.symbols (symbol) on delete set null,
  triggered_at     timestamptz not null default now(),
  trigger_date     date,                       -- phiên dữ liệu kích hoạt (idempotent/ngày)
  message          text not null,
  context_json     jsonb,                      -- giá trị tại thời điểm kích hoạt
  is_read          boolean not null default false,
  email_sent_at    timestamptz,                -- Edge Function đánh dấu sau khi gửi
  linked_signal_id uuid references public.signals (id) on delete set null,
  -- một rule chỉ kích hoạt 1 lần / mã / phiên → idempotent khi job chạy lại
  unique (rule_id, symbol, trigger_date)
);

comment on table public.alerts_triggered is 'Lần kích hoạt cảnh báo. user_id denormalized cho RLS. Idempotent theo (rule,symbol,phiên).';
create index if not exists idx_alerts_user_unread on public.alerts_triggered (user_id, is_read);
create index if not exists idx_alerts_user_time   on public.alerts_triggered (user_id, triggered_at desc);
create index if not exists idx_alerts_email_queue on public.alerts_triggered (email_sent_at) where email_sent_at is null;

-- ---------------------------------------------------------------------
-- RLS — bảng cá nhân: chỉ chủ sở hữu
-- ---------------------------------------------------------------------
alter table public.watchlist enable row level security;
drop policy if exists watchlist_own on public.watchlist;
create policy watchlist_own on public.watchlist
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

alter table public.alert_rules enable row level security;
drop policy if exists alert_rules_own on public.alert_rules;
create policy alert_rules_own on public.alert_rules
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

alter table public.alerts_triggered enable row level security;
-- chủ sở hữu xem + cập nhật (đánh dấu đã đọc); INSERT do job service_role (bypass RLS)
drop policy if exists alerts_triggered_select on public.alerts_triggered;
create policy alerts_triggered_select on public.alerts_triggered
  for select using (user_id = auth.uid());
drop policy if exists alerts_triggered_update on public.alerts_triggered;
create policy alerts_triggered_update on public.alerts_triggered
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());
