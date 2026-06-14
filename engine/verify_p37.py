"""Verify P3.7 — mô phỏng đặt lệnh (CHỈ dry-run, không broker thật).

Test AN TOÀN:
  1) TẮT (armed=false) -> KHÔNG tạo lệnh nào.
  2) BẬT -> tín hiệu mua sinh broker_orders status='dry_run' (giả lập).
  3) Idempotent -> chạy lại KHÔNG nhân đôi lệnh.
  4) Vượt giới hạn cứng (max_daily_orders) -> status='rejected'.
  5) RLS -> user B / anon KHÔNG thấy broker_orders & auto_execute_settings của A.
  6) Simulation-only -> KHÔNG bao giờ có lệnh status='submitted' (đặt thật).

Dùng:
    python verify_p37.py <ANON_KEY>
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

uid_a = db.fetch("profiles", "select=id&email=eq.test-phase1@gmail.com")[0]["id"]
latest = db.fetch("price_history", "select=date&order=date.desc&limit=1")[0]["date"]


def svc_insert(table, row):
    h = db._headers() | {"Prefer": "return=representation"}
    r = requests.post(REST + f"/{table}", headers=h, data=json.dumps(row), timeout=30)
    if r.status_code >= 300:
        raise RuntimeError(f"insert {table} {r.status_code}: {r.text[:300]}")
    return r.json()[0]


def cleanup():
    for s in db.fetch_all("strategies", "select=id&code=eq.VERIFY_P37"):
        requests.delete(REST + f"/broker_orders?strategy_id=eq.{s['id']}", headers=db._headers(), timeout=30)
        requests.delete(REST + f"/signals?strategy_id=eq.{s['id']}", headers=db._headers(), timeout=30)
        requests.delete(REST + f"/strategies?id=eq.{s['id']}", headers=db._headers(), timeout=30)
    requests.delete(REST + f"/broker_orders?user_id=eq.{uid_a}", headers=db._headers(), timeout=30)
    requests.delete(REST + f"/auto_execute_settings?user_id=eq.{uid_a}", headers=db._headers(), timeout=30)


def set_settings(**kw):
    db.upsert("auto_execute_settings", [{"user_id": uid_a, **kw}], on_conflict="user_id")


def add_signal(symbol):
    return svc_insert("signals", {
        "strategy_id": SID, "symbol": symbol, "signal_type": "buy",
        "trigger_date": latest, "price_at_signal": 60000,
    })


def run_exec(force_dry=False):
    import importlib
    import execute_orders
    importlib.reload(execute_orders)
    sys.argv = ["execute_orders", "--date", latest] + (["--dry-run"] if force_dry else [])
    execute_orders.main()


def orders():
    return db.fetch_all("broker_orders", f"select=*&strategy_id=eq.{SID}")


cleanup()

# Chiến lược user validated + auto_execute (đủ điều kiện tự động hóa)
strat = svc_insert("strategies", {
    "code": "VERIFY_P37", "name": "Verify P3.7", "owner_type": "user",
    "owner_user_id": uid_a, "status": "validated", "is_public": False,
    "auto_execute": True, "config_json": {},
})
SID = strat["id"]
add_signal("VCB")

# 1) DISARM -> không lệnh
set_settings(armed=False, execution_mode="dry_run", max_daily_orders=5, max_order_value=50000000)
run_exec()
o1 = orders()
print(f"1) DISARM -> {len(o1)} lệnh (mong 0)")
assert len(o1) == 0

# 2) ARM + dry_run -> dry_run order
set_settings(armed=True, execution_mode="dry_run", max_daily_orders=5, max_order_value=50000000)
run_exec()
o2 = orders()
vcb = [o for o in o2 if o["symbol"] == "VCB"]
print(f"2) ARM dry_run -> {len(vcb)} lệnh VCB, status={vcb[0]['status'] if vcb else '—'}, ref={vcb[0]['broker_ref'] if vcb else '—'}")
assert len(vcb) == 1 and vcb[0]["status"] == "dry_run"
assert (vcb[0]["broker_ref"] or "").startswith("DRYRUN-")
assert vcb[0]["risk_check_json"]["passed"] is True

# 3) Idempotent -> chạy lại không nhân đôi
run_exec()
vcb2 = [o for o in orders() if o["symbol"] == "VCB"]
print(f"3) chạy lại -> VCB vẫn {len(vcb2)} lệnh (mong 1, idempotent)")
assert len(vcb2) == 1

# 4) Vượt giới hạn cứng (max_daily_orders=0) -> rejected, KHÔNG gửi (qty vẫn > 0)
set_settings(armed=True, execution_mode="dry_run", max_daily_orders=0, max_order_value=50000000)
add_signal("BID")
run_exec()
bid = [o for o in orders() if o["symbol"] == "BID"]
print(f"4) max_daily_orders=0 -> BID status={bid[0]['status'] if bid else '—'}, qty={bid[0]['quantity'] if bid else '—'}, reason={bid[0]['risk_check_json']['reason'] if bid else '—'}")
assert len(bid) == 1 and bid[0]["status"] == "rejected"
assert "max_daily_orders" in bid[0]["risk_check_json"]["reason"]

# 5) RLS: B/anon không thấy broker_orders & settings của A
b_ord = requests.get(REST + f"/broker_orders?strategy_id=eq.{SID}&select=id", headers=hb, timeout=30).json()
anon_ord = requests.get(REST + f"/broker_orders?strategy_id=eq.{SID}&select=id", headers={"apikey": ANON}, timeout=30).json()
b_set = requests.get(REST + f"/auto_execute_settings?user_id=eq.{uid_a}&select=user_id", headers=hb, timeout=30).json()
a_set = requests.get(REST + f"/auto_execute_settings?user_id=eq.{uid_a}&select=armed", headers=ha, timeout=30).json()
print(f"5) RLS: B thấy orders={len(b_ord)} anon={len(anon_ord)} | B thấy settings={len(b_set)} | A thấy settings={len(a_set)} (mong 0/0/0/1)")
assert len(b_ord) == 0 and len(anon_ord) == 0 and len(b_set) == 0 and len(a_set) == 1

# 6) Simulation-only: dù settings để 'live', engine LUÔN dry_run, KHÔNG có 'submitted'
set_settings(armed=True, execution_mode="live", max_daily_orders=5, max_order_value=50000000,
             accepted_risk_terms_at="2026-06-14T00:00:00Z")
add_signal("CTG")
run_exec()
ctg = [o for o in orders() if o["symbol"] == "CTG"]
submitted = [o for o in orders() if o["status"] == "submitted"]
print(f"6) settings='live' nhưng engine -> CTG status={ctg[0]['status'] if ctg else '—'}, mode={ctg[0]['mode'] if ctg else '—'} | tổng 'submitted'={len(submitted)}")
assert len(ctg) == 1 and ctg[0]["status"] == "dry_run" and ctg[0]["mode"] == "dry_run"
assert (ctg[0]["broker_ref"] or "").startswith("DRYRUN-") and len(submitted) == 0

cleanup()
print("\nP3.7 VERIFY: PASS")
