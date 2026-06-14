-- =====================================================================
-- STEP P2.4 — Risk settings bổ sung vào profiles (spec §13.4)
-- (Cảnh báo đa điều kiện không cần đổi schema — condition_json là jsonb.)
-- =====================================================================
alter table public.profiles
  add column if not exists max_position_pct           numeric not null default 10,
  add column if not exists max_portfolio_drawdown_pct numeric not null default 15,
  add column if not exists max_open_positions         int     not null default 10;

comment on column public.profiles.max_position_pct is 'Trần % vốn cho 1 vị thế (cảnh báo tập trung quá mức + chặn paper trading).';
comment on column public.profiles.max_portfolio_drawdown_pct is 'Ngưỡng drawdown danh mục để cảnh báo dừng giao dịch.';
comment on column public.profiles.max_open_positions is 'Số vị thế mở tối đa (chặn paper trading).';
