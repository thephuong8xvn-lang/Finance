"""Verify P2.6 E2E: user tao chien luoc -> backtest queue -> validated/draft -> signals -> RLS."""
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


ta, uida = login("test-phase1@gmail.com", "Test123456!")
tb, _ = login("test-phase1b@gmail.com", "Test123456!")
ha = {"apikey": ANON, "Authorization": f"Bearer {ta}", "Content-Type": "application/json"}
hb = {"apikey": ANON, "Authorization": f"Bearer {tb}", "Content-Type": "application/json"}

# don chien luoc verify cu
for s in db.fetch_all("strategies", "select=id&code=like.USER_VERIFY*"):
    requests.delete(config.SUPABASE_URL + f"/rest/v1/strategies?id=eq.{s['id']}", headers=ha, timeout=30)
    db.patch  # noop

# 1) user A tao chien luoc wizard (MA20 cat MA50) - private
cfg = {
    "entry": {"rule": "cross_above", "fast": "MA20", "slow": "MA50"},
    "exit": {"rule": "cross_below", "fast": "MA20", "slow": "MA50"},
    "filters": [
        {"field": "avg_value_20d", "op": ">=", "value": 5},
        {"field": "exchange", "op": "in", "value": ["HOSE", "HNX"]},
    ],
    "risk": {"stop_loss_pct": 8, "target_pct": 20, "max_position_pct": 10},
}
r = requests.post(config.SUPABASE_URL + "/rest/v1/strategies",
                  headers={**ha, "Prefer": "return=representation"},
                  json={"code": "USER_VERIFY_MA2050", "name": "VERIFY MA20/50",
                        "description": "test wizard", "owner_type": "user",
                        "owner_user_id": uida, "config_json": cfg,
                        "layers": ["technical"], "status": "draft", "is_public": False},
                  timeout=30)
assert r.status_code < 300, r.text
sid = r.json()[0]["id"]
print("1) user A tao chien luoc OK", sid[:8])

# 2) user B khong thay (private draft)
rb = requests.get(config.SUPABASE_URL + f"/rest/v1/strategies?id=eq.{sid}", headers=hb, timeout=30)
print("2) user B thay:", len(rb.json()), "row (mong doi 0)")
assert len(rb.json()) == 0

# 3) user B khong sua duoc
rb2 = requests.patch(config.SUPABASE_URL + f"/rest/v1/strategies?id=eq.{sid}",
                     headers={**hb, "Prefer": "return=representation"},
                     json={"name": "hacked"}, timeout=30)
print("3) user B PATCH ->", rb2.status_code, "| sua duoc:", len(rb2.json() or []))
assert len(rb2.json() or []) == 0

# 4) A bam "Chay backtest" (status=backtesting) -> queue xu ly
requests.patch(config.SUPABASE_URL + f"/rest/v1/strategies?id=eq.{sid}",
               headers=ha, json={"status": "backtesting"}, timeout=30)
import process_backtest_queue

process_backtest_queue.main()

st = db.fetch("strategies", f"select=status,latest_backtest_id&id=eq.{sid}")[0]
print("4) sau queue: status =", st["status"], "| co backtest:", bool(st["latest_backtest_id"]))
assert st["status"] in ("validated", "draft") and st["latest_backtest_id"]
bt = db.fetch("backtest_results",
              f"select=total_return_pct,alpha_vs_benchmark,total_trades,validation_method&id=eq.{st['latest_backtest_id']}")[0]
print("   backtest:", bt)

# 5) sinh tin hieu cho chien luoc user (generate_signals da load user strategies)
import generate_signals

sys.argv = ["generate_signals", "--symbols", "HPG,FPT,VNM,SSI,MWG", "--strategy", "USER_VERIFY_MA2050"]
# chi chay duoc neu status van trong (backtesting/validated/live)
if st["status"] == "draft":
    db.patch("strategies", f"id=eq.{sid}", {"status": "validated"})
generate_signals.main()
sigs = db.fetch("signals", f"select=symbol,signal_type,trigger_date&strategy_id=eq.{sid}&order=trigger_date.desc&limit=3")
print("5) tin hieu chien luoc user:", len(sigs), "vd:", sigs[:2])
assert len(sigs) > 0

# 6) user A thay tin hieu cua minh; user B khong thay (chien luoc private)
sa = requests.get(config.SUPABASE_URL + f"/rest/v1/signals?strategy_id=eq.{sid}&select=id", headers=ha, timeout=30).json()
sb = requests.get(config.SUPABASE_URL + f"/rest/v1/signals?strategy_id=eq.{sid}&select=id", headers=hb, timeout=30).json()
print(f"6) signals user A thay: {len(sa)} | user B thay: {len(sb)} (mong doi >0 / 0)")
assert len(sa) > 0 and len(sb) == 0

# don dep
requests.delete(config.SUPABASE_URL + f"/rest/v1/strategies?id=eq.{sid}", headers=ha, timeout=30)
print("\nP2.6 VERIFY: PASS")
