"""Verify P3.6 — cảnh báo đa kênh (web push + Zalo).

Kiểm: schema (notification_channels, profiles.notification_prefs, cột dispatch ở
alerts_triggered), RLS cá nhân kênh, prefs đọc/ghi, hàng chờ dispatch + idempotent,
và logic gate theo loại sự kiện (mô phỏng đúng dispatch-alerts).

Không gọi Deno/Edge thật (web push cần trình duyệt + VAPID, Zalo cần OA token);
phần đó verify tay theo brief. Ở đây verify lát cắt DB + RLS + truy vấn hàng chờ.

Dùng:
    python verify_p36.py <ANON_KEY>
"""
import sys
import json

import requests

import config
import db

ANON = sys.argv[1]
REST = config.SUPABASE_URL + "/rest/v1"


def login(email, pw):
    r = requests.post(config.SUPABASE_URL + "/auth/v1/token?grant_type=password",
                      headers={"apikey": ANON, "Content-Type": "application/json"},
                      json={"email": email, "password": pw}, timeout=30)
    r.raise_for_status()
    return r.json()["access_token"]


ta = login("test-phase1@gmail.com", "Test123456!")
tb = login("test-phase1b@gmail.com", "Test123456!")
ha = {"apikey": ANON, "Authorization": f"Bearer {ta}", "Content-Type": "application/json"}
hb = {"apikey": ANON, "Authorization": f"Bearer {tb}", "Content-Type": "application/json"}

prof_a = db.fetch("profiles", "select=id,notification_prefs&email=eq.test-phase1@gmail.com")[0]
prof_b = db.fetch("profiles", "select=id&email=eq.test-phase1b@gmail.com")[0]
uid_a, uid_b = prof_a["id"], prof_b["id"]


def svc_insert(table, row, prefer="return=representation"):
    h = db._headers() | {"Prefer": prefer}
    r = requests.post(REST + f"/{table}", headers=h, data=json.dumps(row), timeout=30)
    if r.status_code >= 300:
        raise RuntimeError(f"insert {table} {r.status_code}: {r.text[:300]}")
    return r.json() if r.text else None


def cleanup():
    requests.delete(REST + f"/notification_channels?user_id=eq.{uid_a}", headers=db._headers(), timeout=30)
    requests.delete(REST + f"/notification_channels?user_id=eq.{uid_b}", headers=db._headers(), timeout=30)
    for rule in db.fetch_all("alert_rules", "select=id&name=eq.VERIFY_P36"):
        requests.delete(REST + f"/alerts_triggered?rule_id=eq.{rule['id']}", headers=db._headers(), timeout=30)
        requests.delete(REST + f"/alert_rules?id=eq.{rule['id']}", headers=db._headers(), timeout=30)


cleanup()

# 1) Schema: bảng + cột tồn tại
db.fetch("notification_channels", "select=id&limit=1")
assert isinstance(prof_a["notification_prefs"], dict), "profiles.notification_prefs không phải jsonb object"
at_cols = db.fetch("alerts_triggered", "select=id,web_push_sent_at,zalo_sent_at&limit=1")
print(f"1) schema OK | notification_prefs keys={sorted(prof_a['notification_prefs'].keys())}")
assert "signal" in prof_a["notification_prefs"] and "price_alert" in prof_a["notification_prefs"]

# 2) RLS kênh cá nhân: A ghi kênh của A; B/anon KHÔNG đọc được; A đọc được của mình
sub = {"endpoint": "https://example.com/ep/abc", "keys": {"p256dh": "k", "auth": "a"}}
ins = requests.post(REST + "/notification_channels",
                    headers=ha | {"Prefer": "return=representation"},
                    data=json.dumps({"user_id": uid_a, "channel": "web_push",
                                     "config_json": sub, "enabled": True}), timeout=30)
assert ins.status_code < 300, f"A insert kênh lỗi: {ins.status_code} {ins.text[:200]}"
a_sees = requests.get(REST + f"/notification_channels?user_id=eq.{uid_a}&select=channel", headers=ha, timeout=30).json()
b_sees = requests.get(REST + f"/notification_channels?user_id=eq.{uid_a}&select=channel", headers=hb, timeout=30).json()
anon_sees = requests.get(REST + f"/notification_channels?user_id=eq.{uid_a}&select=channel", headers={"apikey": ANON}, timeout=30).json()
print(f"2) RLS kênh: A thấy {len(a_sees)} | B thấy {len(b_sees)} | anon thấy {len(anon_sees)} (mong: 1/0/0)")
assert len(a_sees) == 1 and len(b_sees) == 0 and len(anon_sees) == 0
# A KHÔNG được ghi kênh dưới tên B (WITH CHECK chặn)
bad = requests.post(REST + "/notification_channels", headers=ha,
                    data=json.dumps({"user_id": uid_b, "channel": "zalo", "config_json": {}}), timeout=30)
print(f"   A ghi kênh cho B -> HTTP {bad.status_code} (mong 4xx)")
assert bad.status_code >= 400

# 3) prefs: A đọc/ghi notification_prefs của mình (tắt price_alert rồi khôi phục)
orig = prof_a["notification_prefs"]
upd = requests.patch(REST + f"/profiles?id=eq.{uid_a}", headers=ha,
                     data=json.dumps({"notification_prefs": {**orig, "price_alert": False}}), timeout=30)
assert upd.status_code < 300
now = db.fetch("profiles", f"select=notification_prefs&id=eq.{uid_a}")[0]["notification_prefs"]
print(f"3) prefs ghi được: price_alert={now.get('price_alert')} (mong False)")
assert now.get("price_alert") is False

# 4) Hàng chờ dispatch + idempotent (mô phỏng truy vấn của Edge Function)
rule = svc_insert("alert_rules", {"user_id": uid_a, "name": "VERIFY_P36", "scope": "symbol",
                                  "symbol": "VCB", "condition_json": {"type": "price", "op": "<=", "value": 1},
                                  "channels": ["in_app"]})[0]
trig = svc_insert("alerts_triggered", {"rule_id": rule["id"], "user_id": uid_a, "symbol": "VCB",
                                       "trigger_date": "2026-06-14", "message": "VERIFY_P36 giá chạm ngưỡng",
                                       "context_json": {"close": 1}})[0]
queue = requests.get(REST + "/alerts_triggered?or=(web_push_sent_at.is.null,zalo_sent_at.is.null)"
                     f"&id=eq.{trig['id']}&select=id,user_id,symbol,web_push_sent_at,zalo_sent_at",
                     headers=db._headers(), timeout=30).json()
print(f"4) hàng chờ dispatch chứa cảnh báo mới: {len(queue)==1}")
assert len(queue) == 1

# Mô phỏng quyết định dispatch (giống index.ts): kênh A đang bật web_push, không có zalo.
chans = db.fetch_all("notification_channels", f"select=channel,enabled,config_json&user_id=eq.{uid_a}&enabled=eq.true")
chan_map = {c["channel"]: c for c in chans}
prefs_a = db.fetch("profiles", f"select=notification_prefs&id=eq.{uid_a}")[0]["notification_prefs"]
# event_type của cảnh báo giá = 'price_alert'; A vừa tắt -> phải SKIP cả hai kênh
event_enabled = prefs_a.get("price_alert", True) is not False
print(f"   event=price_alert enabled={event_enabled} (mong False -> skip), web_push chan={'web_push' in chan_map}, zalo chan={'zalo' in chan_map}")
assert event_enabled is False  # đã tắt ở bước 3 -> dispatch sẽ skip (đánh dấu để khỏi xét lại)
# Đánh dấu đã xử lý cả 2 kênh -> rớt khỏi hàng chờ (idempotent)
db.patch("alerts_triggered", f"id=eq.{trig['id']}",
         {"web_push_sent_at": "2026-06-14T08:00:00Z", "zalo_sent_at": "2026-06-14T08:00:00Z"})
again = requests.get(REST + "/alerts_triggered?or=(web_push_sent_at.is.null,zalo_sent_at.is.null)"
                     f"&id=eq.{trig['id']}&select=id", headers=db._headers(), timeout=30).json()
print(f"   sau khi đánh dấu: còn trong hàng chờ? {len(again)} (mong 0 -> idempotent)")
assert len(again) == 0

# 5) Khi BẬT lại price_alert + có kênh web_push -> dispatch SẼ gửi (event_enabled True & có kênh)
db.patch("profiles", f"id=eq.{uid_a}", {"notification_prefs": orig})
prefs_a2 = db.fetch("profiles", f"select=notification_prefs&id=eq.{uid_a}")[0]["notification_prefs"]
would_send_webpush = (prefs_a2.get("price_alert", True) is not False) and ("web_push" in chan_map)
print(f"5) khôi phục prefs: price_alert={prefs_a2.get('price_alert')} -> web_push sẽ gửi? {would_send_webpush} (mong True)")
assert would_send_webpush is True

cleanup()
print("\nP3.6 VERIFY: PASS")
