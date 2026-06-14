-- =====================================================================
-- STEP P2.8 (addendum) — Lịch pg_cron sinh báo cáo định kỳ
-- Tuần: sáng thứ 2 (kỳ = tuần ISO vừa kết thúc).
-- Tháng: mùng 1 (kỳ = tháng vừa kết thúc).
-- generate_all_periodic_reports() chạy security definer, lặp mọi user có lệnh.
-- =====================================================================
create extension if not exists pg_cron;

-- gỡ lịch cũ nếu áp lại (idempotent)
select cron.unschedule(jobid)
from cron.job
where jobname in ('periodic_report_weekly', 'periodic_report_monthly');

-- Thứ 2 hằng tuần, 01:00 — báo cáo tuần ISO vừa qua (current_date - 7).
select cron.schedule(
  'periodic_report_weekly',
  '0 1 * * 1',
  $$select public.generate_all_periodic_reports('week', to_char(current_date - 7, 'IYYY-"W"IW'))$$
);

-- Mùng 1 hằng tháng, 01:30 — báo cáo tháng trước.
select cron.schedule(
  'periodic_report_monthly',
  '30 1 1 * *',
  $$select public.generate_all_periodic_reports('month', to_char((current_date - interval '1 month')::date, 'YYYY-MM'))$$
);
