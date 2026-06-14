-- =====================================================================
-- STEP 1.2 — DỮ LIỆU THỊ TRƯỜNG (lookup + giá)
-- Nền tảng tín hiệu chứng khoán VN — Phase 1
-- Tham chiếu: 01-FUNCTIONAL-SPEC §5 / 03-PHASE1-BUILD-BRIEF Step 1.2
--
-- Bảng: exchanges, sectors, symbols, price_history
--   - price_history PK (symbol, date), có adj_close. Index (symbol,date) [PK] + (date).
--   - Seed exchanges: HOSE/HNX/UPCOM (biên độ 7/10/15, lô 100).
--   - Tìm kiếm mã + tên công ty không dấu (unaccent + pg_trgm) — §17.
--
-- RLS (theo build brief §2):
--   - SELECT cho authenticated
--   - INSERT/UPDATE/DELETE chỉ admin (auth_is_admin) hoặc service_role (bypass)
--
-- Quy ước (§17): lưu giá theo ĐỒNG; mọi tính toán chỉ báo/backtest dùng adj_close;
--                upsert theo PK (idempotent) cho Python engine.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Extensions cho tìm kiếm không dấu
-- ---------------------------------------------------------------------
create extension if not exists unaccent;
create extension if not exists pg_trgm;

-- Wrapper IMMUTABLE để unaccent() dùng được trong index (unaccent gốc là STABLE).
create or replace function public.f_unaccent(text)
returns text
language sql
immutable
parallel safe
strict
as $$
  select public.unaccent('public.unaccent'::regdictionary, $1);
$$;

-- =====================================================================
-- exchanges (lookup) — §5.3
-- =====================================================================
create table if not exists public.exchanges (
  code            text primary key,           -- HOSE / HNX / UPCOM
  name            text not null,
  price_limit_pct numeric not null,           -- biên độ thường: 7 / 10 / 15
  lot_size        int not null default 100,   -- lô chẵn (HOSE = 100)

  constraint exchanges_price_limit_pos check (price_limit_pct > 0),
  constraint exchanges_lot_size_pos    check (lot_size > 0)
);

comment on table public.exchanges is 'Sở giao dịch + biên độ trần/sàn + lô chẵn. Mã hóa đặc thù VN.';

-- Seed (idempotent) — biên độ ngày thường, lô 100
insert into public.exchanges (code, name, price_limit_pct, lot_size) values
  ('HOSE',  'Sở Giao dịch Chứng khoán TP. Hồ Chí Minh', 7,  100),
  ('HNX',   'Sở Giao dịch Chứng khoán Hà Nội',          10, 100),
  ('UPCOM', 'Thị trường UPCoM (HNX)',                   15, 100)
on conflict (code) do update set
  name            = excluded.name,
  price_limit_pct = excluded.price_limit_pct,
  lot_size        = excluded.lot_size;

-- =====================================================================
-- sectors (lookup, ICB/GICS rút gọn) — §5.4
-- =====================================================================
create table if not exists public.sectors (
  id        uuid primary key default gen_random_uuid(),
  code      text unique not null,             -- banking, real_estate, steel...
  name_vi   text not null,                    -- "Ngân hàng", "Bất động sản"...
  parent_id uuid references public.sectors (id)   -- nullable: sub-ngành
);

comment on table public.sectors is 'Ngành/sub-ngành. parent_id cho cây ngành.';

-- =====================================================================
-- symbols — §5.5
-- =====================================================================
create table if not exists public.symbols (
  symbol             text primary key,        -- VNM, HPG, SSI...
  exchange_code      text not null references public.exchanges (code),
  company_name       text,
  sector_id          uuid references public.sectors (id),
  listed_date        date,
  delisted_date      date,                    -- BẮT BUỘC lưu để tránh survivorship bias
  is_active          boolean not null default true,
  outstanding_shares bigint,                  -- số CP lưu hành (market cap)
  foreign_room_pct   numeric,                 -- room ngoại tối đa
  index_membership   text[],                  -- {'VN30','VNINDEX'}...
  tv_symbol          text,                    -- mã TradingView, vd 'HOSE:VNM'
  updated_at         timestamptz not null default now()
);

comment on table public.symbols is 'Danh sách mã CK. Giữ cả mã đã hủy niêm yết (delisted_date) chống survivorship bias.';
comment on column public.symbols.delisted_date is 'Ngày hủy niêm yết — bắt buộc lưu để tránh survivorship bias.';

create index if not exists idx_symbols_exchange on public.symbols (exchange_code);
create index if not exists idx_symbols_sector   on public.symbols (sector_id);
create index if not exists idx_symbols_active    on public.symbols (is_active);
-- Tìm kiếm mã + tên công ty, không dấu (§17): Ctrl+K search
create index if not exists idx_symbols_search on public.symbols
  using gin (public.f_unaccent(symbol || ' ' || coalesce(company_name, '')) gin_trgm_ops);

drop trigger if exists trg_symbols_updated_at on public.symbols;
create trigger trg_symbols_updated_at
  before update on public.symbols
  for each row execute function public.set_updated_at();

-- =====================================================================
-- price_history (cốt lõi) — §5.6
-- Giá thô (open/high/low/close) để hiển thị bảng giá;
-- adj_close (điều chỉnh cổ tức/chia tách) cho MỌI tính toán chỉ báo/backtest.
-- =====================================================================
create table if not exists public.price_history (
  symbol    text not null references public.symbols (symbol) on delete cascade,
  date      date not null,                    -- phiên giao dịch
  open      numeric,
  high      numeric,
  low       numeric,
  close     numeric,
  adj_close numeric,                          -- giá đóng cửa điều chỉnh — dùng để tính toán
  volume    bigint,                           -- khối lượng khớp (cổ phiếu)
  value     numeric,                          -- giá trị giao dịch
  primary key (symbol, date)
);

comment on table public.price_history is 'OHLCV theo phiên. PK (symbol,date) idempotent cho upsert. adj_close dùng cho mọi tính toán.';
comment on column public.price_history.adj_close is 'Giá đóng cửa điều chỉnh cổ tức/chia tách — BẮT BUỘC dùng cho chỉ báo & backtest.';

-- Index (§17): (symbol,date) đã là PK; thêm (date) cho truy vấn theo phiên.
create index if not exists idx_price_history_date on public.price_history (date);

-- =====================================================================
-- RLS — bật trên MỌI bảng thị trường
--   read : authenticated
--   write: auth_is_admin() (service_role bypass RLS ở backend)
-- =====================================================================

-- exchanges
alter table public.exchanges enable row level security;
drop policy if exists exchanges_select on public.exchanges;
create policy exchanges_select on public.exchanges
  for select using (auth.role() = 'authenticated');
drop policy if exists exchanges_modify on public.exchanges;
create policy exchanges_modify on public.exchanges
  for all using (public.auth_is_admin()) with check (public.auth_is_admin());

-- sectors
alter table public.sectors enable row level security;
drop policy if exists sectors_select on public.sectors;
create policy sectors_select on public.sectors
  for select using (auth.role() = 'authenticated');
drop policy if exists sectors_modify on public.sectors;
create policy sectors_modify on public.sectors
  for all using (public.auth_is_admin()) with check (public.auth_is_admin());

-- symbols
alter table public.symbols enable row level security;
drop policy if exists symbols_select on public.symbols;
create policy symbols_select on public.symbols
  for select using (auth.role() = 'authenticated');
drop policy if exists symbols_modify on public.symbols;
create policy symbols_modify on public.symbols
  for all using (public.auth_is_admin()) with check (public.auth_is_admin());

-- price_history
alter table public.price_history enable row level security;
drop policy if exists price_history_select on public.price_history;
create policy price_history_select on public.price_history
  for select using (auth.role() = 'authenticated');
drop policy if exists price_history_modify on public.price_history;
create policy price_history_modify on public.price_history
  for all using (public.auth_is_admin()) with check (public.auth_is_admin());
