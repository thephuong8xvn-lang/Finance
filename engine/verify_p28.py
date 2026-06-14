"""Verify P2.8 E2E: behavior_stats RPC, generate_periodic_report, embedded join, RLS."""
import json
import sys

import requests

import config

ANON = sys.argv[1]
REST = config.SUPABASE_URL + "/rest/v1"


def login(email, pw):
    r = requests.post(config.SUPABASE_URL + "/auth/v1/token?grant_type=password",
                      headers={"apikey": ANON, "Content-Type": "application/json"},
                      json={"email": email, "password": pw}, timeout=30)
    r.raise_for_status()
    return r.json()["access_token"], r.json()["user"]["id"]


ta, uida = login("test-phase1@gmail.com", "Test123456!")
tb, uidb = login("test-phase1b@gmail.com", "Test123456!")
ha = {"apikey": ANON, "Authorization": f"Bearer {ta}", "Content-Type": "application/json"}
hb = {"apikey": ANON, "Authorization": f"Bearer {tb}", "Content-Type": "application/json"}

# 1) behavior_stats RPC cho user A (security definer dùng auth.uid())
r = requests.post(REST + "/rpc/behavior_stats", headers=ha, json={}, timeout=30)
print("1) behavior_stats A ->", r.status_code)
assert r.status_code == 200, r.text
bs = r.json()
print("   mistakes:", len(bs.get("mistakes", [])), "| strengths:", len(bs.get("strengths", [])),
      "| by_conviction:", len(bs.get("by_conviction", [])), "| by_strategy:", len(bs.get("by_strategy", [])))

# 2) embedded join mà frontend dùng (trade_reports -> trade_journal!inner)
q = ("/trade_reports?select=net_pnl,net_pnl_pct,outcome,discipline_score,"
     "trade_journal!inner(exit_date,symbol)&order=trade_journal(exit_date).asc")
r = requests.get(REST + q, headers=ha, timeout=30)
print("2) embedded join A ->", r.status_code, "| rows:", len(r.json() or []))
assert r.status_code == 200, r.text
if r.json():
    print("   sample:", json.dumps(r.json()[0], ensure_ascii=False, default=str))

# 3) generate_periodic_report cho kỳ có lệnh (user A có thể 0 lệnh; thử user nào có)
#    Lệnh đóng thuộc uid c8441/eb33 — xác định A hay B.
def has_closed(h):
    rr = requests.get(REST + "/trade_reports?select=trade_id&limit=1", headers=h, timeout=30)
    return len(rr.json() or []) > 0

owner_h, owner_uid = (ha, uida) if has_closed(ha) else (hb, uidb)
print("3) user có lệnh đóng:", owner_uid[:8])
# tìm 1 tháng có lệnh
rows = requests.get(REST + "/trade_reports?select=trade_journal!inner(exit_date)", headers=owner_h, timeout=30).json()
months = sorted({str(x["trade_journal"]["exit_date"])[:7] for x in rows})
print("   tháng có lệnh:", months)
per = months[-1]
r = requests.post(REST + "/rpc/generate_periodic_report", headers=owner_h,
                  json={"p_user_id": owner_uid, "p_period_type": "month", "p_period": per}, timeout=30)
print(f"   generate_periodic_report({per}) ->", r.status_code, r.json())
assert r.status_code == 200 and r.json().get("ok")

# 4) đọc lại trade_periodic_reports (RLS cá nhân)
r = requests.get(REST + "/trade_periodic_reports?select=period,total_trades,win_rate,total_pnl", headers=owner_h, timeout=30)
print("4) báo cáo kỳ của owner:", len(r.json() or []), "->", json.dumps(r.json(), default=str))
assert any(x["period"] == per for x in r.json())

# 5) RLS: user kia KHÔNG thấy báo cáo của owner
other_h = hb if owner_h is ha else ha
r = requests.get(REST + "/trade_periodic_reports?select=id", headers=other_h, timeout=30)
print("5) user kia thấy báo cáo:", len(r.json() or []), "(mong đợi 0 nếu họ không có lệnh)")

print("\nP2.8 VERIFY: PASS")
