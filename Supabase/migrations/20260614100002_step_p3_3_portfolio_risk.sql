-- =====================================================================
-- STEP P3.3 — Phân tích rủi ro danh mục (VaR + tương quan + tập trung)
-- Spec: 06-PHASE3-BUILD-BRIEF §2. Tính trên vị thế MỞ (thật: trade_journal,
-- ảo: paper_positions). Ma trận tương quan + VaR historical/parametric +
-- đóng góp rủi ro + tập trung ngành. Engine tính (numpy), ghi snapshot EOD.
-- RLS cá nhân.
-- =====================================================================

-- Ngưỡng tập trung ngành (bổ sung risk settings P2.4)
alter table public.profiles
  add column if not exists max_sector_concentration_pct numeric not null default 40;

create table if not exists public.portfolio_risk_snapshots (
  id                    uuid primary key default gen_random_uuid(),
  user_id               uuid not null references auth.users (id) on delete cascade,
  scope                 text not null check (scope in ('real','paper')),
  portfolio_id          uuid references public.paper_portfolios (id) on delete cascade,  -- null = sổ lệnh thật
  date                  date not null,
  n_positions           int,
  portfolio_value       numeric,                  -- giá trị vị thế mở (đồng)
  window_days           int,                      -- số phiên dùng tính (vd 120)
  var_95_pct            numeric,                  -- VaR historical 95% (% danh mục, 1 phiên)
  var_99_pct            numeric,                  -- VaR historical 99%
  var_95_amount         numeric,                  -- VaR 95% quy ra đồng
  var_99_amount         numeric,
  var_95_param_pct      numeric,                  -- VaR parametric 95% (đối chiếu)
  annualized_vol_pct    numeric,                  -- biến động danh mục annualized
  max_pair_corr         numeric,                  -- tương quan cặp cao nhất
  max_pair_json         jsonb,                    -- {a,b,corr}
  positions_json        jsonb,                    -- [{symbol,value,weight_pct,vol_pct,risk_contribution_pct,sector}]
  correlation_json      jsonb,                    -- {symbols:[...], matrix:[[...]]}
  top_concentration_json jsonb,                   -- [{sector,pct}] theo ngành
  suggestions_json      jsonb not null default '[]'::jsonb,  -- cảnh báo dạng [{level,text}]
  created_at            timestamptz not null default now()
);

comment on table public.portfolio_risk_snapshots is 'P3.3 — ảnh chụp rủi ro danh mục (VaR/tương quan/tập trung) theo phiên. Engine tính, RLS cá nhân.';

create index if not exists idx_portfolio_risk_user on public.portfolio_risk_snapshots (user_id, scope, date desc);

alter table public.portfolio_risk_snapshots enable row level security;
drop policy if exists portfolio_risk_own on public.portfolio_risk_snapshots;
create policy portfolio_risk_own on public.portfolio_risk_snapshots
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
