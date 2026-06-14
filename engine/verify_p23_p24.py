"""Verify P2.3 (screener) + P2.4 (canh bao da dieu kien) tren DB live."""
import sys

import requests

import config
import db

ANON = sys.argv[1]


def login(email, pw):
    r = requests.post(config.SUPABASE_URL + "/auth/v1/token?grant_type=password",
                      headers={"apikey": ANON, "Content-Type": "application/json"},
                      json={"email": email, "password": pw}, timeout=30)
    r.raise_for_status()
    return r.json()["access_token"], r.json()["user"]["id"]


tok, uid = login("test-phase1@gmail.com", "Test123456!")
h = {"apikey": ANON, "Authorization": f"Bearer {tok}", "Content-Type": "application/json"}

# ===== P2.3: run_screener voi dieu kien co ban + ky thuat =====
crit = {"conditions": [
    {"field": "pe", "op": "lt", "value": 15},
    {"field": "roe", "op": "gt", "value": 10},
    {"field": "rsi14", "op": "lt", "value": 60},
]}
r = requests.post(config.SUPABASE_URL + "/rest/v1/rpc/run_screener",
                  headers=h, json={"criteria": crit}, timeout=60)
print("P2.3 run_screener HTTP", r.status_code)
rows = r.json()
print(f"  {len(rows)} ma khop P/E<15 & ROE>10 & RSI<60:")
for x in rows[:8]:
    print(f"   {x['symbol']:5s} PE={x['pe']} ROE={x['roe']} RSI={round(x['rsi14'],1) if x['rsi14'] else None}")
# doi chieu tay 1 ma
for x in rows:
    assert float(x["pe"]) < 15 and float(x["roe"]) > 10 and float(x["rsi14"]) < 60
print("  doi chieu dieu kien: OK")

# field khong hop le -> phai bi chan
r2 = requests.post(config.SUPABASE_URL + "/rest/v1/rpc/run_screener", headers=h,
                   json={"criteria": {"conditions": [{"field": "symbol; drop table", "op": "lt", "value": 1}]}},
                   timeout=30)
print("  injection test HTTP", r2.status_code, "(mong doi 400)")
assert r2.status_code >= 400

# saved_screens
r3 = requests.post(config.SUPABASE_URL + "/rest/v1/saved_screens",
                   headers={**h, "Prefer": "return=representation"},
                   json={"user_id": uid, "name": "VERIFY-P23", "criteria_json": crit}, timeout=30)
assert r3.status_code < 300, r3.text
sid = r3.json()[0]["id"]
print("  saved_screens insert OK")
requests.delete(config.SUPABASE_URL + f"/rest/v1/saved_screens?id=eq.{sid}", headers=h, timeout=30)

# ===== P2.4: rule da dieu kien =====
# don rule verify cu
old = db.fetch_all("alert_rules", "select=id&name=eq.VERIFY-P24")
for o in old:
    db.rpc if False else None
    requests.delete(config.SUPABASE_URL + f"/rest/v1/alert_rules?id=eq.{o['id']}",
                    headers={**h}, timeout=30)

cond = {"type": "all_of", "conditions": [
    {"type": "indicator", "indicator": "RSI14", "op": "<", "value": 50},
    {"type": "fundamental", "field": "pe", "op": "<", "value": 15},
]}
r4 = requests.post(config.SUPABASE_URL + "/rest/v1/alert_rules",
                   headers={**h, "Prefer": "return=representation"},
                   json={"user_id": uid, "name": "VERIFY-P24", "scope": "symbol", "symbol": "HPG",
                         "condition_json": cond, "channels": ["in_app"], "is_active": True,
                         "cooldown_hours": 0}, timeout=30)
assert r4.status_code < 300, r4.text
rule_id = r4.json()[0]["id"]
print("P2.4 tao rule da dieu kien OK (HPG: RSI<50 AND PE<15)")

# chay scan
import scan_alerts

scan_alerts.main()

trg = db.fetch("alerts_triggered", f"select=symbol,message&rule_id=eq.{rule_id}")
print("  triggered:", trg)
assert len(trg) == 1 and "VÀ" in trg[0]["message"]

# rule khong thoa (PE > 50) -> khong ban
cond2 = {"type": "all_of", "conditions": [
    {"type": "indicator", "indicator": "RSI14", "op": "<", "value": 50},
    {"type": "fundamental", "field": "pe", "op": ">", "value": 50},
]}
r5 = requests.post(config.SUPABASE_URL + "/rest/v1/alert_rules",
                   headers={**h, "Prefer": "return=representation"},
                   json={"user_id": uid, "name": "VERIFY-P24-NEG", "scope": "symbol", "symbol": "HPG",
                         "condition_json": cond2, "channels": ["in_app"], "is_active": True,
                         "cooldown_hours": 0}, timeout=30)
rule2 = r5.json()[0]["id"]
scan_alerts.main()
trg2 = db.fetch("alerts_triggered", f"select=id&rule_id=eq.{rule2}")
print("  rule khong thoa ->", len(trg2), "alert (mong doi 0)")
assert len(trg2) == 0

# don dep
for rid in (rule_id, rule2):
    requests.delete(config.SUPABASE_URL + f"/rest/v1/alert_rules?id=eq.{rid}", headers=h, timeout=30)

print("\nP2.3 + P2.4 VERIFY: PASS")
