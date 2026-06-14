"""Verify P3.3 E2E: VaR + tương quan (đối chiếu tay), cảnh báo corr>0.8, RLS."""
import sys

import numpy as np
import pandas as pd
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

# dọn portfolio verify cũ của A
for p in db.fetch_all("paper_portfolios", f"select=id&user_id=eq.{uida}&name=eq.VERIFY_P33"):
    requests.delete(REST + f"/paper_portfolios?id=eq.{p['id']}", headers=db._headers(), timeout=30)

# 1) tạo portfolio + 3 vị thế (VCB,BID ngân hàng tương quan cao + HPG thép)
pf = db.upsert("paper_portfolios",
               [{"user_id": uida, "name": "VERIFY_P33", "initial_capital": 1e9, "cash_balance": 1e9}],
               on_conflict="id")
pid = db.fetch_all("paper_portfolios", f"select=id&user_id=eq.{uida}&name=eq.VERIFY_P33&order=created_at.desc&limit=1")[0]["id"]
db.upsert("paper_positions", [
    {"portfolio_id": pid, "symbol": "VCB", "quantity": 1000, "avg_cost": 60000},
    {"portfolio_id": pid, "symbol": "BID", "quantity": 2000, "avg_cost": 40000},
    {"portfolio_id": pid, "symbol": "HPG", "quantity": 5000, "avg_cost": 23000},
], on_conflict="portfolio_id,symbol")
print("1) portfolio + 3 vị thế OK", pid[:8])

# 2) chạy engine
import compute_portfolio_risk
sys.argv = ["compute_portfolio_risk", "--window", "120"]
compute_portfolio_risk.main()

# 3) A đọc snapshot (RLS)
snap = requests.get(REST + f"/portfolio_risk_snapshots?portfolio_id=eq.{pid}&select=*&order=created_at.desc&limit=1", headers=ha, timeout=30).json()
assert snap, "A không đọc được snapshot"
s = snap[0]
print(f"3) snapshot: n={s['n_positions']} | VaR95={s['var_95_pct']}% ({s['var_95_amount']}đ) | VaR99={s['var_99_pct']}% | param={s['var_95_param_pct']}% | annVol={s['annualized_vol_pct']}% | maxcorr={s['max_pair_corr']}")
assert s["n_positions"] == 3
assert s["var_95_pct"] > 0 and s["var_99_pct"] >= s["var_95_pct"]
assert s["correlation_json"] and len(s["correlation_json"]["symbols"]) == 3

# 4) đối chiếu tay: tương quan VCB-BID từ adj_close (120 phiên)
asof = compute_portfolio_risk._latest_date()
rets = compute_portfolio_risk._returns(["VCB", "BID", "HPG"], 120, asof)
manual_corr = float(rets["VCB"].corr(rets["BID"]))
syms = s["correlation_json"]["symbols"]
mat = s["correlation_json"]["matrix"]
i, j = syms.index("VCB"), syms.index("BID")
snap_corr = mat[i][j]
print(f"4) corr VCB-BID: snapshot={snap_corr} vs đối chiếu tay={round(manual_corr,3)} (sai số {abs(snap_corr-manual_corr):.4f})")
assert abs(snap_corr - manual_corr) < 0.01

# 5) cảnh báo corr>0.8 phải bật
sug_texts = " ".join(x["text"] for x in s["suggestions_json"])
has_corr_warn = s["max_pair_corr"] >= 0.8 and ("tương quan" in sug_texts.lower())
print(f"5) max_pair_corr={s['max_pair_corr']} | cảnh báo tương quan cao: {has_corr_warn}")
assert s["max_pair_corr"] >= 0.8 and has_corr_warn

# 6) đóng góp rủi ro tổng ~100%
tot_contrib = sum(p["risk_contribution_pct"] for p in s["positions_json"])
print(f"6) tổng đóng góp rủi ro: {round(tot_contrib,1)}% (mong đợi ~100%)")
assert 98 <= tot_contrib <= 102

# 7) RLS: B không thấy snapshot của A
rb = requests.get(REST + f"/portfolio_risk_snapshots?portfolio_id=eq.{pid}&select=id", headers=hb, timeout=30)
print("7) B thấy snapshot của A:", len(rb.json() or []), "(mong đợi 0)")
assert len(rb.json() or []) == 0

# dọn dẹp
requests.delete(REST + f"/paper_portfolios?id=eq.{pid}", headers=db._headers(), timeout=30)
print("\nP3.3 VERIFY: PASS")
