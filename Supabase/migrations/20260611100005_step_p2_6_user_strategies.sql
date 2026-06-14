-- =====================================================================
-- STEP P2.6 — Chiến lược người dùng (wizard không-code) — spec §8, §9.4
-- RLS strategies:
--   SELECT: chiến lược hệ thống · của mình · của user khác nếu public+validated
--   INSERT/UPDATE/DELETE: chủ sở hữu (owner_type='user') · admin toàn quyền
-- Signals của chiến lược user: chỉ chủ sở hữu (hoặc strategy public+validated) thấy.
-- =====================================================================

drop policy if exists strategies_select on public.strategies;
create policy strategies_select on public.strategies
  for select using (
    owner_type = 'system'
    or owner_user_id = auth.uid()
    or (is_public and status = 'validated')
    or public.auth_is_admin()
  );

drop policy if exists strategies_user_insert on public.strategies;
create policy strategies_user_insert on public.strategies
  for insert with check (
    (owner_type = 'user' and owner_user_id = auth.uid())
    or public.auth_is_admin()
  );

drop policy if exists strategies_user_update on public.strategies;
create policy strategies_user_update on public.strategies
  for update using (
    (owner_type = 'user' and owner_user_id = auth.uid()) or public.auth_is_admin()
  ) with check (
    (owner_type = 'user' and owner_user_id = auth.uid()) or public.auth_is_admin()
  );

drop policy if exists strategies_user_delete on public.strategies;
create policy strategies_user_delete on public.strategies
  for delete using (
    (owner_type = 'user' and owner_user_id = auth.uid()) or public.auth_is_admin()
  );

-- policy modify cũ (admin-only FOR ALL) không còn cần — đã tách theo lệnh
drop policy if exists strategies_modify on public.strategies;

-- =====================================================================
-- signals: tín hiệu của chiến lược user chỉ hiển thị cho chủ sở hữu
-- (hoặc mọi người nếu chiến lược public+validated). Hệ thống: giữ nguyên.
-- =====================================================================
drop policy if exists signals_select on public.signals;
create policy signals_select on public.signals
  for select using (
    exists (
      select 1 from public.strategies st
      where st.id = strategy_id
        and (
          st.owner_type = 'system'
          or st.owner_user_id = auth.uid()
          or (st.is_public and st.status = 'validated')
        )
    )
    or public.auth_is_admin()
  );

-- backtest_results: cho phép user đọc kết quả backtest chiến lược của mình/public
drop policy if exists backtest_results_select on public.backtest_results;
create policy backtest_results_select on public.backtest_results
  for select using (
    exists (
      select 1 from public.strategies st
      where st.id = strategy_id
        and (
          st.owner_type = 'system'
          or st.owner_user_id = auth.uid()
          or (st.is_public and st.status = 'validated')
        )
    )
    or public.auth_is_admin()
  );
