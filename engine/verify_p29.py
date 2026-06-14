"""Verify P2.9 E2E: journal_entries CRUD + RLS, mood_stats RPC, gắn lệnh."""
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

# don entry verify cu
requests.delete(REST + "/journal_entries?content=like.VERIFY_P29*", headers=ha, timeout=30)

# 1) lay 1 lenh dong cua A de gan
tr = requests.get(REST + "/trade_journal?select=id,symbol&status=eq.closed&limit=1", headers=ha, timeout=30).json()
trade_id = tr[0]["id"] if tr else None
print("1) lenh dong cua A:", tr[0]["symbol"] if tr else "(khong co)")

# 2) tao entry gan lenh + mood confident
r = requests.post(REST + "/journal_entries", headers={**ha, "Prefer": "return=representation"},
                  json={"user_id": uida, "mood": "confident", "trade_id": trade_id,
                        "content": "VERIFY_P29 tu tin vao lenh theo ke hoach",
                        "tags": ["ky_luat", "verify"]}, timeout=30)
print("2) tao entry ->", r.status_code)
assert r.status_code < 300, r.text
eid = r.json()[0]["id"]

# them 1 entry mood fomo gan cung lenh de co phan bo
requests.post(REST + "/journal_entries", headers=ha,
              json={"user_id": uida, "mood": "fomo", "trade_id": trade_id,
                    "content": "VERIFY_P29 fomo mua duoi", "tags": []}, timeout=30)

# 3) A doc lai timeline
ea = requests.get(REST + "/journal_entries?select=id,mood,content&order=entry_date.desc", headers=ha, timeout=30).json()
print("3) A thay", len(ea), "entry")
assert len(ea) >= 2

# 4) mood_stats RPC cho A
ms = requests.post(REST + "/rpc/mood_stats", headers=ha, json={}, timeout=30)
print("4) mood_stats A ->", ms.status_code)
assert ms.status_code == 200, ms.text
data = ms.json()
print("   distribution:", json.dumps(data["distribution"], ensure_ascii=False))
print("   by_mood:", json.dumps(data["by_mood"], ensure_ascii=False))
assert len(data["distribution"]) >= 2
# entry gan lenh dong -> by_mood phai co
assert len(data["by_mood"]) >= 1

# 5) RLS: B khong thay entry cua A
eb = requests.get(REST + f"/journal_entries?id=eq.{eid}&select=id", headers=hb, timeout=30).json()
print("5) B thay entry cua A:", len(eb), "(mong doi 0)")
assert len(eb) == 0

# 6) B khong xoa duoc entry cua A
rd = requests.delete(REST + f"/journal_entries?id=eq.{eid}", headers={**hb, "Prefer": "return=representation"}, timeout=30)
print("6) B DELETE entry A -> xoa duoc:", len(rd.json() or []), "(mong doi 0)")
assert len(rd.json() or []) == 0

# don dep
requests.delete(REST + "/journal_entries?content=like.VERIFY_P29*", headers=ha, timeout=30)
print("\nP2.9 VERIFY: PASS")
