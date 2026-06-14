-- =====================================================================
-- VERIFY Step 1.2 — insert thủ công 1 mã + vài phiên giá → query ra đúng.
-- Chạy bằng service_role (SQL editor của Supabase chạy với quyền owner,
-- bypass RLS) hoặc psql với role bypass RLS.
-- =====================================================================

-- 1) exchanges đã seed đủ 3 sàn?
select code, name, price_limit_pct, lot_size from public.exchanges order by code;
--   HNX 10 / HOSE 7 / UPCOM 15 — lot_size 100

-- 2) Insert 1 sector + 1 symbol (idempotent)
insert into public.sectors (code, name_vi) values ('steel', 'Thép')
on conflict (code) do nothing;

insert into public.symbols (
  symbol, exchange_code, company_name, sector_id,
  listed_date, is_active, outstanding_shares, foreign_room_pct,
  index_membership, tv_symbol
) values (
  'HPG', 'HOSE', 'CTCP Tập đoàn Hòa Phát',
  (select id from public.sectors where code = 'steel'),
  '2007-11-15', true, 5814000000, 49,
  array['VN30','VNINDEX'], 'HOSE:HPG'
)
on conflict (symbol) do update set
  company_name = excluded.company_name,
  tv_symbol    = excluded.tv_symbol;

-- 3) Insert vài phiên giá (giá lưu theo ĐỒNG; adj_close cho tính toán)
insert into public.price_history (symbol, date, open, high, low, close, adj_close, volume, value) values
  ('HPG', '2026-06-09', 26500, 26900, 26400, 26800, 26800, 18500000, 494800000000),
  ('HPG', '2026-06-10', 26800, 27200, 26700, 27100, 27100, 21300000, 575630000000),
  ('HPG', '2026-06-11', 27100, 27500, 27000, 27300, 27300, 19800000, 539550000000)
on conflict (symbol, date) do update set
  open = excluded.open, high = excluded.high, low = excluded.low,
  close = excluded.close, adj_close = excluded.adj_close,
  volume = excluded.volume, value = excluded.value;

-- 4) Query ra đúng?
select s.symbol, s.company_name, e.code as exchange, e.price_limit_pct,
       ph.date, ph.close, ph.adj_close, ph.volume
from public.symbols s
join public.exchanges e on e.code = s.exchange_code
join public.price_history ph on ph.symbol = s.symbol
where s.symbol = 'HPG'
order by ph.date;

-- 5) Tìm kiếm không dấu (gõ "hoa phat" ra HPG)
select symbol, company_name
from public.symbols
where public.f_unaccent(symbol || ' ' || coalesce(company_name, '')) ilike public.f_unaccent('%hoa phat%');

-- 6) (tùy chọn) dọn dữ liệu test
-- delete from public.price_history where symbol = 'HPG';
-- delete from public.symbols where symbol = 'HPG';
-- delete from public.sectors where code = 'steel';
