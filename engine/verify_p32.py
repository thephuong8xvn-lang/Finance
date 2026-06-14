"""Verify P3.2 E2E: market_regimes (đủ phiên, phân loại đúng), RLS, gate tín hiệu theo regime."""
import sys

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
    return r.json()["access_token"], r.json()["user"]["id"]


ta, uida = login("test-phase1@gmail.com", "Test123456!")
ha = {"apikey": ANON, "Authorization": f"Bearer {ta}", "Content-Type": "application/json"}
anon_only = {"apikey": ANON, "Content-Type": "application/json"}

# 1) đủ phiên (>=200)
n = db.count("market_regimes")
print("1) market_regimes:", n, "phiên (mong đợi >=200)")
assert n >= 200

# 2) phân loại đúng: H2/2022 sập -> down + high vol
d = db.fetch("market_regimes", "select=trend,volatility,vnindex_vs_ma200_pct&date=eq.2022-11-15")
print("2) 2022-11-15:", d[0] if d else "(thiếu)", "(mong đợi trend=down)")
assert d and d[0]["trend"] == "down"
# và giai đoạn tăng 2025 gần đây không phải down
ups = db.fetch("market_regimes", "select=trend&date=gte.2025-06-01&trend=eq.up")
print("   số phiên 'up' từ 2025-06:", len(ups), "(thị trường tăng — hợp lý)")
assert len(ups) > 0

# 3) RLS: anon KHÔNG đọc được, authenticated đọc được
ra = requests.get(REST + "/market_regimes?select=date&limit=1", headers=anon_only, timeout=30)
print("3) anon đọc:", len(ra.json() or []), "(mong đợi 0) | authenticated đọc:",
      len(requests.get(REST + "/market_regimes?select=date&limit=1", headers=ha, timeout=30).json()))
assert len(ra.json() or []) == 0

# 4) GATE tín hiệu theo regime
regime_map = {r["date"]: r["trend"] for r in db.fetch_all("market_regimes", "select=date,trend")}
syms = "HPG,FPT,SSI,VNM,MWG,SSI,VCB,VHM"
cfg_base = {
    "entry": {"rule": "cross_above", "fast": "MA20", "slow": "MA50"},
    "exit": {"rule": "cross_below", "fast": "MA20", "slow": "MA50"},
    "filters": [], "risk": {"stop_loss_pct": 8, "target_pct": 20, "max_position_pct": 10},
}

# dọn chiến lược + tín hiệu verify cũ
for s in db.fetch_all("strategies", "select=id&code=eq.VERIFY_P32_REGIME"):
    requests.delete(REST + f"/signals?strategy_id=eq.{s['id']}", headers=ha, timeout=30)
    requests.delete(REST + f"/strategies?id=eq.{s['id']}", headers=ha, timeout=30)

# tạo chiến lược user, status validated, preferred_regimes=['up']
r = requests.post(REST + "/strategies", headers={**ha, "Prefer": "return=representation"},
                  json={"code": "VERIFY_P32_REGIME", "name": "VERIFY P32 regime",
                        "owner_type": "user", "owner_user_id": uida,
                        "config_json": {**cfg_base, "preferred_regimes": ["up"]},
                        "layers": ["technical"], "status": "validated", "is_public": False}, timeout=30)
assert r.status_code < 300, r.text
sid = r.json()[0]["id"]

import generate_signals
sys.argv = ["generate_signals", "--strategy", "VERIFY_P32_REGIME", "--symbols", syms]
generate_signals.main()

buys_gated = db.fetch_all("signals", f"select=trigger_date&strategy_id=eq.{sid}&signal_type=eq.buy")
bad = [b["trigger_date"] for b in buys_gated if regime_map.get(str(b["trigger_date"])[:10]) != "up"]
print(f"4) gate ['up']: {len(buys_gated)} tín hiệu MUA, lệch regime: {len(bad)} (mong đợi 0)")
assert len(bad) == 0, f"có buy lệch regime: {bad[:5]}"

# 5) gỡ gate -> phải có thêm tín hiệu mua trên ngày KHÔNG phải 'up'
requests.delete(REST + f"/signals?strategy_id=eq.{sid}", headers=ha, timeout=30)
db.patch("strategies", f"id=eq.{sid}", {"config_json": cfg_base})  # bỏ preferred_regimes
sys.argv = ["generate_signals", "--strategy", "VERIFY_P32_REGIME", "--symbols", syms]
generate_signals.main()
buys_all = db.fetch_all("signals", f"select=trigger_date&strategy_id=eq.{sid}&signal_type=eq.buy")
non_up = [b for b in buys_all if regime_map.get(str(b["trigger_date"])[:10]) != "up"]
print(f"5) không gate: {len(buys_all)} tín hiệu MUA, trong đó {len(non_up)} trên ngày không-'up'")
print(f"   -> gate đã lọc bớt: {len(buys_all)} - {len(buys_gated)} = {len(buys_all) - len(buys_gated)} tín hiệu")
assert len(buys_all) > len(buys_gated) and len(non_up) > 0

# dọn dẹp
requests.delete(REST + f"/signals?strategy_id=eq.{sid}", headers=ha, timeout=30)
requests.delete(REST + f"/strategies?id=eq.{sid}", headers=ha, timeout=30)
print("\nP3.2 VERIFY: PASS")
