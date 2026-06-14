"""Verify P2.10 E2E: intraday_quotes ghi đúng + RLS (đọc authenticated, ghi admin)."""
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


ta, _ = login("test-phase1@gmail.com", "Test123456!")
ha = {"apikey": ANON, "Authorization": f"Bearer {ta}", "Content-Type": "application/json"}
anon_only = {"apikey": ANON, "Content-Type": "application/json"}

# 1) authenticated đọc được (poll_once đã ghi sẵn vài mã)
r = requests.get(REST + "/intraday_quotes?select=symbol,price,change_pct,total_volume,updated_at&order=symbol", headers=ha, timeout=30)
print("1) authenticated SELECT ->", r.status_code, "| rows:", len(r.json() or []))
assert r.status_code == 200 and len(r.json()) > 0, r.text
print("   sample:", r.json()[0])

# 2) anon (chưa đăng nhập) KHÔNG đọc được (RLS authenticated)
r = requests.get(REST + "/intraday_quotes?select=symbol", headers=anon_only, timeout=30)
print("2) anon SELECT ->", r.status_code, "| rows:", len(r.json() or []), "(mong đợi 0)")
assert len(r.json() or []) == 0

# 3) user thường KHÔNG ghi được (RLS modify = admin/service_role)
r = requests.post(REST + "/intraday_quotes", headers={**ha, "Prefer": "return=representation"},
                  json={"symbol": "HPG", "ts": "2026-06-12T10:00:00+07:00", "price": 99999}, timeout=30)
wrote = r.status_code < 300 and len(r.json() or []) > 0
print("3) user thường INSERT ->", r.status_code, "| ghi được:", wrote, "(mong đợi False)")
assert not wrote

# 4) giá phải theo ĐỒNG (HPG ~ 20k-25k đồng, không phải nghìn)
hpg = requests.get(REST + "/intraday_quotes?symbol=eq.HPG&select=price,ref_price,ceil_price,floor_price", headers=ha, timeout=30).json()
if hpg:
    p = float(hpg[0]["price"])
    print(f"4) HPG price = {p} đồng (kỳ vọng 10000-30000)")
    assert 10000 <= p <= 30000, "giá không theo đồng?"

print("\nP2.10 VERIFY: PASS")
