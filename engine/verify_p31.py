"""Verify P3.1 E2E: queue optimization, engine quét lưới IS/OOS, RLS, áp best_params."""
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
tb, uidb = login("test-phase1b@gmail.com", "Test123456!")
ha = {"apikey": ANON, "Authorization": f"Bearer {ta}", "Content-Type": "application/json"}
hb = {"apikey": ANON, "Authorization": f"Bearer {tb}", "Content-Type": "application/json"}

sid = db.fetch("strategies", "select=id&code=eq.MA_CROSS_50_200")[0]["id"]

# dọn verify cũ
for s in db.fetch_all("strategies", "select=id&code=like.MA_CROSS_50_200_OPT_*"):
    requests.delete(REST + f"/strategies?id=eq.{s['id']}", headers=ha, timeout=30)

# 1) B KHÔNG insert optimization hộ A được (RLS WITH CHECK)
rb = requests.post(REST + "/strategy_optimizations",
                   headers={**hb, "Prefer": "return=representation"},
                   json={"strategy_id": sid, "user_id": uida, "status": "queued"}, timeout=30)
print("1) B insert hộ A ->", rb.status_code, "| tạo được:", len(rb.json() or []) if rb.status_code < 300 else 0, "(mong đợi 0)")
assert not (rb.status_code < 300 and rb.json())

# 2) A queue optimization
ra = requests.post(REST + "/strategy_optimizations",
                   headers={**ha, "Prefer": "return=representation"},
                   json={"strategy_id": sid, "user_id": uida, "status": "queued"}, timeout=30)
assert ra.status_code < 300, ra.text
opt_id = ra.json()[0]["id"]
print("2) A queue optimization OK", opt_id[:8])

# 3) engine xử lý queue (quét lưới — mất ~70s)
import optimize_strategy
optimize_strategy._process_row({"id": opt_id, "strategy_id": sid})

# 4) đọc lại kết quả
row = db.fetch("strategy_optimizations",
               f"select=status,n_combinations,in_sample_metric,out_sample_metric,overfit_flag,best_params_json,results_json&id=eq.{opt_id}")[0]
print(f"4) status={row['status']} | combos={row['n_combinations']} | IS={row['in_sample_metric']} OOS={row['out_sample_metric']} | overfit={row['overfit_flag']}")
assert row["status"] == "done"
assert row["n_combinations"] and row["n_combinations"] >= 10
assert row["results_json"] and len(row["results_json"]) >= 5
best = row["best_params_json"]
assert best and "entry" in best and "exit" in best and "risk" in best
# mỗi tổ hợp có đủ metric IS + OOS
r0 = row["results_json"][0]
assert "is_return_pct" in r0 and "oos_return_pct" in r0 and "overfit" in r0
print("   best:", best["entry"].get("fast"), "/", best["entry"].get("slow"), "| risk", best["risk"])

# 5) RLS: B không thấy optimization của A
rb2 = requests.get(REST + f"/strategy_optimizations?id=eq.{opt_id}&select=id", headers=hb, timeout=30)
print("5) B thấy optimization của A:", len(rb2.json() or []), "(mong đợi 0)")
assert len(rb2.json() or []) == 0

# 6) áp best_params -> tạo chiến lược draft (không đụng bản gốc)
orig = db.fetch("strategies", f"select=config_json,layers&id=eq.{sid}")[0]
merged = {**orig["config_json"], "entry": best["entry"], "exit": best["exit"], "risk": best["risk"]}
rc = requests.post(REST + "/strategies", headers={**ha, "Prefer": "return=representation"},
                   json={"code": f"MA_CROSS_50_200_OPT_{opt_id[:4].upper()}",
                         "name": "MA Cross (tối ưu)", "owner_type": "user", "owner_user_id": uida,
                         "config_json": merged, "layers": orig["layers"] or ["technical"],
                         "status": "draft", "is_public": False}, timeout=30)
assert rc.status_code < 300, rc.text
new_sid = rc.json()[0]["id"]
print("6) tạo draft tối ưu OK", new_sid[:8], "| config khớp best:",
      merged["entry"] == best["entry"] and merged["risk"] == best["risk"])

# 7) bản gốc KHÔNG bị đổi
og = db.fetch("strategies", f"select=config_json&id=eq.{sid}")[0]["config_json"]
print("7) bản gốc giữ nguyên entry:", og["entry"] == orig["config_json"]["entry"])
assert og["entry"] == orig["config_json"]["entry"]

# 8) config draft chạy được (detect_events không lỗi)
fr, _, se = optimize_strategy._preload(["HPG"], "2024-06-01", "2026-06-13", optimize_strategy._needed_codes(merged))
import strategy_rules as srules
evs = srules.detect_events("MA_OPT", merged, fr["HPG"], se.get("HPG", ""))
print("8) detect_events trên draft tối ưu:", len(evs), "sự kiện (chạy được)")

# dọn dẹp
requests.delete(REST + f"/strategies?id=eq.{new_sid}", headers=ha, timeout=30)
print("\nP3.1 VERIFY: PASS")
