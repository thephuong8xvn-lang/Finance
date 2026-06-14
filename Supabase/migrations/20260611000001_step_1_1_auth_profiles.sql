-- =====================================================================
-- STEP 1.1 — AUTH & PROFILES
-- Nền tảng tín hiệu chứng khoán VN — Phase 1
-- Tham chiếu: 01-FUNCTIONAL-SPEC §4 / 03-PHASE1-BUILD-BRIEF Step 1.1
--
-- Nội dung:
--   - enum user_role (user / admin)
--   - bảng profiles (1-1 với auth.users)
--   - helper auth_is_admin()  (security definer → tránh đệ quy RLS)
--   - trigger handle_new_user() tạo profiles tự động
--   - trigger set_updated_at() giữ updated_at
--   - RLS: chủ sở hữu đọc/sửa của mình; admin đọc hết
--
-- Lưu ý: Bật Auth email + Google OAuth ở Dashboard / config.toml (cấu hình,
--        không phải SQL). Xem README.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Extensions (gen_random_uuid)
-- ---------------------------------------------------------------------
create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- Helper: set_updated_at()  — dùng chung cho mọi bảng có updated_at
-- ---------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- Enum role
-- ---------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_type where typname = 'user_role') then
    create type public.user_role as enum ('user', 'admin');
  end if;
end
$$;

-- ---------------------------------------------------------------------
-- Bảng profiles
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id                     uuid primary key references auth.users (id) on delete cascade,
  email                  text,
  full_name              text,
  avatar_url             text,
  role                   public.user_role not null default 'user',
  -- Cấu hình rủi ro mặc định (đặc thù VN: vốn VND, phí CTCK ~0.15%, rủi ro 2%/lệnh)
  default_capital        numeric not null default 100000000,   -- 100.000.000 ₫
  risk_per_trade_pct     numeric not null default 2,            -- % rủi ro tối đa mỗi lệnh
  broker_fee_pct         numeric not null default 0.15,         -- phí CTCK / chiều (%)
  accepted_disclaimer_at timestamptz,                           -- thời điểm xác nhận miễn trừ
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),

  constraint profiles_default_capital_nonneg    check (default_capital >= 0),
  constraint profiles_risk_pct_range            check (risk_per_trade_pct >= 0 and risk_per_trade_pct <= 100),
  constraint profiles_broker_fee_nonneg         check (broker_fee_pct >= 0 and broker_fee_pct <= 100)
);

comment on table public.profiles is 'Hồ sơ người dùng, 1-1 với auth.users. Tự tạo qua trigger handle_new_user().';

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- Helper: auth_is_admin()
-- SECURITY DEFINER + bypass RLS → đọc role mà KHÔNG gây đệ quy policy
-- trên chính bảng profiles.
-- ---------------------------------------------------------------------
create or replace function public.auth_is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'admin'
  );
$$;

comment on function public.auth_is_admin() is 'TRUE nếu user hiện tại có role=admin. Dùng trong RLS các bảng thị trường.';

-- ---------------------------------------------------------------------
-- Trigger: handle_new_user() — tạo profiles khi có user mới
-- ---------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, avatar_url)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'),
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- RLS: profiles
--   - SELECT: chính chủ hoặc admin
--   - UPDATE: chỉ chính chủ
--   - INSERT/DELETE: không mở cho client (trigger lo INSERT; service_role bypass)
-- ---------------------------------------------------------------------
alter table public.profiles enable row level security;

drop policy if exists profiles_select_own_or_admin on public.profiles;
create policy profiles_select_own_or_admin on public.profiles
  for select
  using (id = auth.uid() or public.auth_is_admin());

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update
  using (id = auth.uid())
  with check (id = auth.uid());
