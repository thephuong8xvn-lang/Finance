-- =====================================================================
-- Bảng giá realtime — thêm price_history vào publication supabase_realtime
-- để frontend tự cập nhật khi EOD nạp dữ liệu mới (insert/update).
-- Idempotent: chỉ add nếu chưa có.
-- =====================================================================
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'price_history'
  ) then
    alter publication supabase_realtime add table public.price_history;
  end if;
end
$$;
