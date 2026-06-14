// =====================================================================
// Edge Function: send-alert-emails  (Step 1.7)
// Đọc hàng chờ alerts_triggered (email_sent_at IS NULL, rule có kênh 'email'),
// gửi email qua Resend, rồi đánh dấu email_sent_at.
//
// Chạy bằng service_role (bypass RLS). Gọi định kỳ sau scan_alerts (pg_cron / cron ngoài).
//
// ENV cần đặt (supabase secrets set ...):
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY  (Supabase tự cấp khi deploy)
//   RESEND_API_KEY                            (khóa Resend)
//   ALERT_FROM_EMAIL                          (vd "Tin hiệu CK <alerts@yourdomain.vn>")
//
// Deploy:
//   supabase functions deploy send-alert-emails
//   supabase secrets set RESEND_API_KEY=... ALERT_FROM_EMAIL=...
//   (gọi thử) supabase functions invoke send-alert-emails
// =====================================================================
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY") ?? "";
const FROM = Deno.env.get("ALERT_FROM_EMAIL") ?? "Tin hieu CK <onboarding@resend.dev>";

const admin = createClient(SUPABASE_URL, SERVICE_KEY);

async function sendEmail(to: string, subject: string, html: string) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ from: FROM, to, subject, html }),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}: ${await res.text()}`);
  return await res.json();
}

Deno.serve(async (_req) => {
  // Lấy hàng chờ: alert chưa gửi email, có người nhận, rule bật kênh email.
  const { data: rows, error } = await admin
    .from("alerts_triggered")
    .select("id, symbol, message, triggered_at, user_id, profiles(email), alert_rules!inner(channels)")
    .is("email_sent_at", null)
    .contains("alert_rules.channels", ["email"])
    .limit(100);

  if (error) {
    return new Response(JSON.stringify({ error: error.message }), { status: 500 });
  }

  const dryRun = RESEND_API_KEY === "";
  let sent = 0;
  const results: unknown[] = [];

  for (const r of rows ?? []) {
    // deno-lint-ignore no-explicit-any
    const email = (r as any).profiles?.email as string | undefined;
    if (!email) continue;
    const subject = `[Cảnh báo] ${r.symbol ?? ""} — ${r.message}`.slice(0, 120);
    const html = `
      <div style="font-family:Inter,Arial,sans-serif">
        <h3>🔔 Cảnh báo cổ phiếu ${r.symbol ?? ""}</h3>
        <p>${r.message}</p>
        <p style="color:#888;font-size:12px">Thời điểm: ${r.triggered_at}</p>
        <hr/>
        <p style="color:#888;font-size:11px">Công cụ hỗ trợ phân tích — KHÔNG phải lời khuyên đầu tư.</p>
      </div>`;

    try {
      if (!dryRun) {
        await sendEmail(email, subject, html);
      }
      await admin
        .from("alerts_triggered")
        .update({ email_sent_at: new Date().toISOString() })
        .eq("id", r.id);
      sent++;
      results.push({ id: r.id, to: email, status: dryRun ? "dry_run_marked" : "sent" });
    } catch (e) {
      results.push({ id: r.id, to: email, error: String(e) });
    }
  }

  return new Response(JSON.stringify({ queued: rows?.length ?? 0, sent, dryRun, results }), {
    headers: { "Content-Type": "application/json" },
  });
});
