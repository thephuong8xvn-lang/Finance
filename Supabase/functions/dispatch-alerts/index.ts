// =====================================================================
// Edge Function: dispatch-alerts  (Step P3.6)
// Fan-out cảnh báo đa kênh NGOÀI email: Web Push (VAPID) + Zalo OA.
// (Email do send-alert-emails xử lý song song — KHÔNG đụng vào ở đây.)
//
// Đọc hàng chờ alerts_triggered (web_push_sent_at/zalo_sent_at IS NULL),
// với mỗi cảnh báo gửi tới các kênh user đã BẬT trong notification_channels,
// tôn trọng profiles.notification_prefs theo loại sự kiện. Lỗi một kênh KHÔNG
// chặn kênh khác; mỗi kênh đánh dấu *_sent_at riêng để idempotent.
//
// Chạy bằng service_role (bypass RLS). Gọi định kỳ sau scan_alerts (cùng nhịp
// với send-alert-emails — pg_cron / cron ngoài / sau run_eod bước 8).
//
// ENV cần đặt (supabase secrets set ...):
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY  (Supabase tự cấp khi deploy)
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY      (cặp khóa VAPID, base64url)
//   VAPID_SUBJECT                            (mailto:you@domain.vn) — mặc định mailto
//   ZALO_OA_ACCESS_TOKEN                     (token Zalo Official Account)
//
// Deploy:
//   supabase functions deploy dispatch-alerts
//   supabase secrets set VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=... \
//     VAPID_SUBJECT=mailto:alerts@yourdomain.vn ZALO_OA_ACCESS_TOKEN=...
//   (gọi thử) supabase functions invoke dispatch-alerts
//
// Sinh cặp VAPID:  npx web-push generate-vapid-keys
// =====================================================================
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const VAPID_PUBLIC_KEY = Deno.env.get("VAPID_PUBLIC_KEY") ?? "";
const VAPID_PRIVATE_KEY = Deno.env.get("VAPID_PRIVATE_KEY") ?? "";
const VAPID_SUBJECT = Deno.env.get("VAPID_SUBJECT") ?? "mailto:alerts@viet-trader.vn";
const ZALO_OA_ACCESS_TOKEN = Deno.env.get("ZALO_OA_ACCESS_TOKEN") ?? "";

const admin = createClient(SUPABASE_URL, SERVICE_KEY);

const webPushReady = VAPID_PUBLIC_KEY !== "" && VAPID_PRIVATE_KEY !== "";
if (webPushReady) {
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
}
const zaloReady = ZALO_OA_ACCESS_TOKEN !== "";

const LIMIT = 100;

// Suy ra loại sự kiện của một cảnh báo từ rule để khớp notification_prefs.
// scope=strategy hoặc có linked_signal_id -> 'signal'; còn lại -> 'price_alert'.
// (báo cáo kỳ / GDKHQ đi nguồn khác, prefs vẫn để dành cho tương lai.)
function eventType(row: any): string {
  if (row.linked_signal_id) return "signal";
  const scope = row.alert_rules?.scope;
  if (scope === "strategy") return "signal";
  return "price_alert";
}

function notifTitle(row: any): string {
  return `🔔 ${row.symbol ?? "Cảnh báo"}`;
}

async function sendWebPush(sub: any, title: string, body: string, url: string) {
  // sub = đối tượng PushSubscription đã lưu (endpoint + keys)
  const payload = JSON.stringify({ title, body, url });
  await webpush.sendNotification(sub, payload);
}

async function sendZalo(userId: string, text: string) {
  const res = await fetch("https://openapi.zalo.me/v3.0/oa/message/cs", {
    method: "POST",
    headers: { "Content-Type": "application/json", "access_token": ZALO_OA_ACCESS_TOKEN },
    body: JSON.stringify({ recipient: { user_id: userId }, message: { text } }),
  });
  const json = await res.json().catch(() => ({}));
  // Zalo trả error:0 khi thành công; HTTP vẫn 200 dù lỗi nghiệp vụ.
  if (!res.ok || (json && json.error && json.error !== 0)) {
    throw new Error(`Zalo ${res.status}: ${JSON.stringify(json).slice(0, 300)}`);
  }
  return json;
}

Deno.serve(async (_req) => {
  // Hàng chờ: cảnh báo chưa đẩy web push HOẶC chưa gửi zalo.
  const { data: rows, error } = await admin
    .from("alerts_triggered")
    .select(
      "id, user_id, symbol, message, triggered_at, linked_signal_id, web_push_sent_at, zalo_sent_at, alert_rules(scope)",
    )
    .or("web_push_sent_at.is.null,zalo_sent_at.is.null")
    .order("triggered_at", { ascending: true })
    .limit(LIMIT);

  if (error) {
    return new Response(JSON.stringify({ error: error.message }), { status: 500 });
  }

  const dryRun = !webPushReady && !zaloReady;
  const userIds = [...new Set((rows ?? []).map((r) => r.user_id))];

  // Tải kênh đang bật + prefs cho các user liên quan (gộp truy vấn).
  const channelsByUser = new Map<string, any[]>();
  const prefsByUser = new Map<string, any>();
  if (userIds.length > 0) {
    const { data: chans } = await admin
      .from("notification_channels")
      .select("user_id, channel, config_json, enabled")
      .in("user_id", userIds)
      .eq("enabled", true)
      .in("channel", ["web_push", "zalo"]);
    for (const c of chans ?? []) {
      const arr = channelsByUser.get(c.user_id) ?? [];
      arr.push(c);
      channelsByUser.set(c.user_id, arr);
    }
    const { data: profs } = await admin
      .from("profiles")
      .select("id, notification_prefs")
      .in("id", userIds);
    for (const p of profs ?? []) prefsByUser.set(p.id, p.notification_prefs ?? {});
  }

  let webPushSent = 0;
  let zaloSent = 0;
  const results: unknown[] = [];

  for (const r of rows ?? []) {
    const chans = channelsByUser.get(r.user_id) ?? [];
    const prefs = prefsByUser.get(r.user_id) ?? {};
    const evt = eventType(r);
    const eventEnabled = prefs[evt] !== false; // mặc định bật nếu thiếu khóa
    const title = notifTitle(r);
    const body = r.message ?? "";
    const url = r.symbol ? `/stocks/${r.symbol}` : "/alerts";

    // ----- Web Push -----
    if (r.web_push_sent_at === null) {
      const wp = chans.find((c) => c.channel === "web_push");
      if (!eventEnabled || !wp) {
        // Không có kênh/đã tắt loại sự kiện -> đánh dấu để khỏi xét lại.
        await admin.from("alerts_triggered").update({ web_push_sent_at: new Date().toISOString() }).eq("id", r.id);
        results.push({ id: r.id, channel: "web_push", status: !eventEnabled ? "skipped_pref" : "no_channel" });
      } else {
        try {
          if (!dryRun && webPushReady) await sendWebPush(wp.config_json, title, body, url);
          await admin.from("alerts_triggered").update({ web_push_sent_at: new Date().toISOString() }).eq("id", r.id);
          webPushSent++;
          results.push({ id: r.id, channel: "web_push", status: dryRun ? "dry_run_marked" : "sent" });
        } catch (e) {
          // Lỗi 1 kênh KHÔNG chặn kênh khác; KHÔNG đánh dấu để thử lại lần sau.
          results.push({ id: r.id, channel: "web_push", error: String(e) });
        }
      }
    }

    // ----- Zalo -----
    if (r.zalo_sent_at === null) {
      const zl = chans.find((c) => c.channel === "zalo");
      const zaloUid = zl?.config_json?.user_id;
      if (!eventEnabled || !zl || !zaloUid) {
        await admin.from("alerts_triggered").update({ zalo_sent_at: new Date().toISOString() }).eq("id", r.id);
        results.push({ id: r.id, channel: "zalo", status: !eventEnabled ? "skipped_pref" : "no_channel" });
      } else {
        try {
          if (!dryRun && zaloReady) await sendZalo(zaloUid, `${title}\n${body}`);
          await admin.from("alerts_triggered").update({ zalo_sent_at: new Date().toISOString() }).eq("id", r.id);
          zaloSent++;
          results.push({ id: r.id, channel: "zalo", status: dryRun ? "dry_run_marked" : "sent" });
        } catch (e) {
          results.push({ id: r.id, channel: "zalo", error: String(e) });
        }
      }
    }
  }

  return new Response(
    JSON.stringify({ queued: rows?.length ?? 0, webPushSent, zaloSent, dryRun, results }),
    { headers: { "Content-Type": "application/json" } },
  );
});
