-- =====================================================================
-- STEP P3.4 — ML dự báo xu hướng (chống overfit/leakage)
-- Spec: 06-PHASE3-BUILD-BRIEF §2. Model coi như MỘT nguồn tín hiệu, chỉ ra
-- prediction khi VƯỢT BASELINE ngoài mẫu (beats_baseline + status='validated').
-- Tách time-series walk-forward, embargo = horizon (chống leakage nhãn).
-- RLS nhóm thị trường (đọc authenticated, ghi service_role/admin).
-- =====================================================================
create table if not exists public.ml_models (
  id                  uuid primary key default gen_random_uuid(),
  name                text not null,
  algo                text not null,            -- vd 'hist_gradient_boosting'
  feature_set_version text not null,            -- vd 'tech_regime_v1'
  horizon             int not null,             -- số phiên dự báo tới (vd 10)
  universe            text not null,            -- vd 'VN30'
  trained_from        date,
  trained_to          date,
  n_samples           int,
  n_features          int,
  seed                int,
  oos_metric_json     jsonb,                    -- accuracy/auc/baseline/strategy fwd return... (ngoài mẫu)
  beats_baseline      boolean not null default false,
  status              text not null default 'experimental'
                        check (status in ('experimental','validated','retired')),
  note                text,
  created_at          timestamptz not null default now()
);

comment on table public.ml_models is 'P3.4 — đăng ký model ML + metric ngoài mẫu. Chỉ status=validated (beats_baseline) mới được sinh prediction ra UI.';

create index if not exists idx_ml_models_status on public.ml_models (status, created_at desc);

create table if not exists public.ml_predictions (
  id                uuid primary key default gen_random_uuid(),
  model_id          uuid not null references public.ml_models (id) on delete cascade,
  symbol            text not null references public.symbols (symbol) on delete cascade,
  date              date not null,              -- ngày ra dự báo (as-of)
  horizon           int not null,
  pred_direction    text not null check (pred_direction in ('up','down')),
  pred_score        numeric,                    -- xác suất 'up' [0..1]
  realized_outcome  text check (realized_outcome in ('up','down')),  -- điền sau khi đủ horizon
  realized_return_pct numeric,
  created_at        timestamptz not null default now(),
  unique (model_id, symbol, date)
);

comment on table public.ml_predictions is 'P3.4 — dự báo của model validated; realized_* điền sau khi đủ horizon để theo dõi độ chính xác thực.';

create index if not exists idx_ml_pred_model_date on public.ml_predictions (model_id, date desc);
create index if not exists idx_ml_pred_symbol on public.ml_predictions (symbol, date desc);

-- RLS — nhóm thị trường: đọc authenticated, ghi admin/service_role
alter table public.ml_models enable row level security;
drop policy if exists ml_models_select on public.ml_models;
create policy ml_models_select on public.ml_models
  for select using (auth.role() = 'authenticated');
drop policy if exists ml_models_modify on public.ml_models;
create policy ml_models_modify on public.ml_models
  for all using (public.auth_is_admin()) with check (public.auth_is_admin());

alter table public.ml_predictions enable row level security;
drop policy if exists ml_pred_select on public.ml_predictions;
create policy ml_pred_select on public.ml_predictions
  for select using (auth.role() = 'authenticated');
drop policy if exists ml_pred_modify on public.ml_predictions;
create policy ml_pred_modify on public.ml_predictions
  for all using (public.auth_is_admin()) with check (public.auth_is_admin());
