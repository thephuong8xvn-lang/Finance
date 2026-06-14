-- =====================================================================
-- STEP P2.10 (TÙY CHỌN) — Giá trong phiên (intraday) realtime
-- Spec §5.7. Lưu SNAPSHOT mới nhất mỗi mã (PK symbol) — bảng bị chặn
-- kích thước (1 row/mã), đủ cho nhãn realtime ở bảng giá.
-- EOD vẫn là nguồn sự thật cho chỉ báo/tín hiệu. Giá lưu theo ĐỒNG
-- (price_board trả sẵn đồng, KHÔNG ×1000 như history).
-- =====================================================================
create table if not exists public.intraday_quotes (
  symbol        text primary key references public.symbols (symbol) on delete cascade,
  ts            timestamptz not null,          -- thời điểm khớp gần nhất (nguồn)
  price         numeric,                        -- giá khớp gần nhất (đồng)
  ref_price     numeric,                        -- tham chiếu phiên
  ceil_price    numeric,                        -- trần
  floor_price   numeric,                        -- sàn
  change_pct    numeric,                        -- % so tham chiếu
  total_volume  bigint,                         -- KL lũy kế phiên
  bid_price     numeric,                        -- giá mua tốt nhất
  ask_price     numeric,                        -- giá bán tốt nhất
  updated_at    timestamptz not null default now()
);

comment on table public.intraday_quotes is 'Snapshot giá trong phiên (P2.10). 1 row/mã, upsert mỗi vòng polling 15s. Giá theo đồng.';

create index if not exists idx_intraday_quotes_updated on public.intraday_quotes (updated_at);

drop trigger if exists trg_intraday_quotes_updated_at on public.intraday_quotes;
create trigger trg_intraday_quotes_updated_at
  before update on public.intraday_quotes
  for each row execute function public.set_updated_at();

-- RLS — nhóm "thị trường": đọc authenticated, ghi admin/service_role
alter table public.intraday_quotes enable row level security;
drop policy if exists intraday_quotes_select on public.intraday_quotes;
create policy intraday_quotes_select on public.intraday_quotes
  for select using (auth.role() = 'authenticated');
drop policy if exists intraday_quotes_modify on public.intraday_quotes;
create policy intraday_quotes_modify on public.intraday_quotes
  for all using (public.auth_is_admin()) with check (public.auth_is_admin());

-- Cho phép realtime (Supabase Realtime publication) trên bảng này.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'intraday_quotes'
  ) then
    alter publication supabase_realtime add table public.intraday_quotes;
  end if;
end $$;
