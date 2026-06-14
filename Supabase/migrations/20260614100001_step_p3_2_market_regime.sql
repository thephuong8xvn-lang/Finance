-- =====================================================================
-- STEP P3.2 — Nhận diện chế độ thị trường (market regime)
-- Spec: 06-PHASE3-BUILD-BRIEF §2. Phân loại bằng LUẬT MINH BẠCH (no black-box):
-- trend (VN-Index vs MA50/MA200), volatility (vol 20 phiên), breadth (% mã > MA50).
-- Tính EOD, backfill ≥ 200 phiên. RLS nhóm thị trường.
-- strategies.config_json có thể khai báo "preferred_regimes" (mảng trend up/down/side)
-- → generate_signals chỉ phát tín hiệu MUA khi trend ngày đó nằm trong danh sách.
-- =====================================================================
create table if not exists public.market_regimes (
  date                  date primary key,
  trend                 text not null check (trend in ('up','down','side')),
  volatility            text not null check (volatility in ('high','low')),
  regime                text not null,            -- nhãn gộp dễ đọc (vd 'Tăng · biến động thấp')
  breadth_pct           numeric,                  -- % mã active có close > MA50
  vnindex_close         numeric,
  vnindex_ma50          numeric,
  vnindex_ma200         numeric,
  vnindex_vs_ma200_pct  numeric,                  -- % VN-Index so MA200
  vol_annualized_pct    numeric,                  -- độ lệch chuẩn lợi suất 20 phiên (annualized)
  note                  text,
  created_at            timestamptz not null default now()
);

comment on table public.market_regimes is 'P3.2 — chế độ thị trường EOD theo luật minh bạch (trend/vol/breadth). RLS đọc authenticated.';

create index if not exists idx_market_regimes_date on public.market_regimes (date desc);

-- RLS — nhóm "thị trường": đọc authenticated, ghi admin/service_role
alter table public.market_regimes enable row level security;
drop policy if exists market_regimes_select on public.market_regimes;
create policy market_regimes_select on public.market_regimes
  for select using (auth.role() = 'authenticated');
drop policy if exists market_regimes_modify on public.market_regimes;
create policy market_regimes_modify on public.market_regimes
  for all using (public.auth_is_admin()) with check (public.auth_is_admin());
