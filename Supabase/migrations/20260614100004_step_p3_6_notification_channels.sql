-- =====================================================================
-- STEP P3.6 — Cảnh báo đa kênh (web push VAPID + Zalo OA)
-- Spec: 06-PHASE3-BUILD-BRIEF §2 (Step P3.6).
-- Mở rộng phát cảnh báo ngoài email (Edge Function send-alert-emails đã có).
--
--   - notification_channels: mỗi user đăng ký từng kênh (email/web_push/zalo)
--     kèm config (web push subscription / zalo user id) + bật/tắt. RLS cá nhân.
--   - profiles.notification_prefs: bật/tắt theo LOẠI sự kiện (tín hiệu / cảnh
--     báo giá / báo cáo kỳ / GDKHQ). Mặc định bật hết.
--   - alerts_triggered: thêm cột đánh dấu đã gửi từng kênh để idempotent + tách
--     lỗi (email_sent_at đã có ở Step 1.7).
--
-- Edge Function dispatch-alerts đọc hàng chờ (web_push_sent_at / zalo_sent_at IS
-- NULL), fan-out theo kênh user bật; lỗi 1 kênh không chặn kênh khác.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Enum kênh thông báo
-- ---------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_type where typname = 'notification_channel') then
    create type public.notification_channel as enum ('email', 'web_push', 'zalo');
  end if;
end
$$;

-- ---------------------------------------------------------------------
-- notification_channels — 1 row / (user, kênh)
-- config_json:
--   web_push -> đối tượng PushSubscription { endpoint, keys:{p256dh,auth} }
--   zalo     -> { "user_id": "<zalo user id đã follow OA>" }
--   email    -> {} (địa chỉ lấy từ profiles.email; row chỉ để bật/tắt)
-- ---------------------------------------------------------------------
create table if not exists public.notification_channels (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  channel     public.notification_channel not null,
  config_json jsonb not null default '{}'::jsonb,
  enabled     boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (user_id, channel)
);

comment on table public.notification_channels is 'P3.6 — đăng ký kênh nhận cảnh báo của user (email/web_push/zalo) + config + bật/tắt. RLS theo user_id.';
create index if not exists idx_notif_channels_user on public.notification_channels (user_id);
create index if not exists idx_notif_channels_enabled on public.notification_channels (channel) where enabled;

drop trigger if exists trg_notif_channels_updated_at on public.notification_channels;
create trigger trg_notif_channels_updated_at
  before update on public.notification_channels
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- profiles.notification_prefs — bật/tắt theo loại sự kiện
-- ---------------------------------------------------------------------
alter table public.profiles
  add column if not exists notification_prefs jsonb not null
    default '{"signal": true, "price_alert": true, "periodic_report": true, "corporate_action": true}'::jsonb;

comment on column public.profiles.notification_prefs is 'P3.6 — bật/tắt cảnh báo theo loại sự kiện (signal/price_alert/periodic_report/corporate_action). dispatch-alerts tôn trọng.';

-- ---------------------------------------------------------------------
-- alerts_triggered — đánh dấu đã gửi từng kênh (idempotent + tách lỗi)
-- ---------------------------------------------------------------------
alter table public.alerts_triggered
  add column if not exists web_push_sent_at timestamptz,
  add column if not exists zalo_sent_at     timestamptz;

comment on column public.alerts_triggered.web_push_sent_at is 'P3.6 — thời điểm dispatch-alerts đã đẩy web push (NULL = chưa gửi).';
comment on column public.alerts_triggered.zalo_sent_at is 'P3.6 — thời điểm dispatch-alerts đã gửi Zalo (NULL = chưa gửi).';

-- Hàng chờ dispatch: cảnh báo mới chưa đẩy hết kênh.
create index if not exists idx_alerts_webpush_queue on public.alerts_triggered (web_push_sent_at) where web_push_sent_at is null;
create index if not exists idx_alerts_zalo_queue    on public.alerts_triggered (zalo_sent_at)      where zalo_sent_at is null;

-- ---------------------------------------------------------------------
-- RLS — notification_channels: chỉ chủ sở hữu (INSERT/SELECT/UPDATE/DELETE)
-- (Edge Function dispatch-alerts đọc bằng service_role → bypass RLS.)
-- ---------------------------------------------------------------------
alter table public.notification_channels enable row level security;
drop policy if exists notif_channels_own on public.notification_channels;
create policy notif_channels_own on public.notification_channels
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
