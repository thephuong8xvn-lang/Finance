-- =====================================================================
-- STEP P3.1 — Tối ưu tham số chiến lược (walk-forward optimizer)
-- Spec: 06-PHASE3-BUILD-BRIEF §2. Quét lưới tham số trên IS/OOS,
-- chọn theo metric ngoài mẫu, gắn cờ overfit khi gap IS-vs-OOS lớn.
-- Hàng đợi: UI insert row status='queued' → engine optimize_strategy.py xử lý.
-- RLS theo người yêu cầu (user_id), KHÔNG ghi đè chiến lược gốc.
-- =====================================================================
create table if not exists public.strategy_optimizations (
  id                  uuid primary key default gen_random_uuid(),
  strategy_id         uuid not null references public.strategies (id) on delete cascade,
  user_id             uuid not null references auth.users (id) on delete cascade,
  status              text not null default 'queued'
                        check (status in ('queued','running','done','failed')),
  param_grid_json     jsonb,                 -- mô tả lưới (engine tự sinh từ config)
  results_json        jsonb not null default '[]'::jsonb,  -- mảng tổ hợp + metric IS/OOS
  best_params_json    jsonb,                 -- entry/exit/risk tốt nhất theo OOS
  in_sample_metric    numeric,               -- return % của best trên in-sample
  out_sample_metric   numeric,               -- return % của best trên out-of-sample
  overfit_flag        boolean not null default false,
  n_combinations      int,
  walk_forward_windows int,                  -- số cửa sổ (IS/OOS = 2)
  error               text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

comment on table public.strategy_optimizations is 'P3.1 — kết quả quét lưới tham số walk-forward (IS/OOS). Chọn theo OOS, cờ overfit khi gap lớn. RLS theo user yêu cầu.';

create index if not exists idx_strategy_opt_user on public.strategy_optimizations (user_id, strategy_id, created_at desc);
create index if not exists idx_strategy_opt_queue on public.strategy_optimizations (status) where status = 'queued';

drop trigger if exists trg_strategy_opt_updated_at on public.strategy_optimizations;
create trigger trg_strategy_opt_updated_at
  before update on public.strategy_optimizations
  for each row execute function public.set_updated_at();

-- RLS — cá nhân: user chỉ thấy/tạo optimization của chính mình.
alter table public.strategy_optimizations enable row level security;
drop policy if exists strategy_opt_own on public.strategy_optimizations;
create policy strategy_opt_own on public.strategy_optimizations
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
