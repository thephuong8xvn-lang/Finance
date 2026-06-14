"""Verify P3.4 E2E: train ra OOS metric + seed, model kém bị gác, model validated
sinh prediction + backfill realized, RLS thị trường."""
import sys
from pathlib import Path

import requests

import config
import db

ANON = sys.argv[1]
REST = config.SUPABASE_URL + "/rest/v1"
MODELS_DIR = Path(__file__).resolve().parent / "models"


def login(email, pw):
    r = requests.post(config.SUPABASE_URL + "/auth/v1/token?grant_type=password",
                      headers={"apikey": ANON, "Content-Type": "application/json"},
                      json={"email": email, "password": pw}, timeout=30)
    r.raise_for_status()
    return r.json()["access_token"]


ta = login("test-phase1@gmail.com", "Test123456!")
ha = {"apikey": ANON, "Authorization": f"Bearer {ta}", "Content-Type": "application/json"}
anon_only = {"apikey": ANON, "Content-Type": "application/json"}

# 1) train 1 model (walk-forward) -> ml_models có OOS metric + seed
import train_model
sys.argv = ["train_model", "--horizon", "10", "--group", "VN30", "--seed", "7", "--name", "VERIFY_P34"]
train_model.main()
m = db.fetch_all("ml_models", "select=id,status,seed,n_samples,oos_metric_json,beats_baseline&name=eq.VERIFY_P34&order=created_at.desc&limit=1")[0]
mid = m["id"]
oos = m["oos_metric_json"]
print(f"1) model {mid[:8]} | status={m['status']} | seed={m['seed']} | samples={m['n_samples']}")
print(f"   OOS: acc={oos['accuracy']} auc={oos['auc']} baseline={oos['baseline']} beats={oos['beats_baseline']}")
assert m["seed"] == 7 and m["n_samples"] > 1000
assert "accuracy" in oos and "auc" in oos and "baseline" in oos
assert m["status"] in ("experimental", "validated")

# 2) nếu experimental -> ml_predict KHÔNG sinh prediction cho nó
import ml_predict
if m["status"] == "experimental":
    sys.argv = ["ml_predict"]
    ml_predict.main()
    p = db.fetch_all("ml_predictions", f"select=id&model_id=eq.{mid}")
    print(f"2) model experimental -> prediction: {len(p)} (mong đợi 0)")
    assert len(p) == 0

# 3) force-promote validated (test plumbing) -> ml_predict sinh prediction (phiên cũ để backfill được)
db.patch("ml_models", f"id=eq.{mid}", {"status": "validated"})
sys.argv = ["ml_predict", "--date", "2026-04-15"]
ml_predict.main()
preds = db.fetch_all("ml_predictions", f"select=symbol,date,pred_direction,pred_score,realized_outcome,realized_return_pct&model_id=eq.{mid}&order=symbol")
print(f"3) model validated -> {len(preds)} prediction")
assert len(preds) > 0
assert all(p["pred_direction"] in ("up", "down") and p["pred_score"] is not None for p in preds)
print("   ví dụ:", {k: preds[0][k] for k in ("symbol", "date", "pred_direction", "pred_score")})

# 4) backfill realized (phiên 2026-04-15 đã đủ horizon 10) -> đối chiếu tay 1 mã
filled = [p for p in preds if p["realized_outcome"] is not None]
print(f"4) realized đã điền: {len(filled)}/{len(preds)}")
assert len(filled) > 0
p0 = filled[0]
rows = mgmt_rows = db.fetch_all("price_history", f"select=date,adj_close&symbol=eq.{p0['symbol']}&order=date")
dates = [r["date"] for r in rows]
i = dates.index(str(p0["date"]))
manual_ret = (float(rows[i + 10]["adj_close"]) / float(rows[i]["adj_close"]) - 1) * 100
print(f"   {p0['symbol']} {p0['date']}: realized={p0['realized_return_pct']}% vs tay={round(manual_ret,4)}% | outcome={p0['realized_outcome']}")
assert abs(float(p0["realized_return_pct"]) - manual_ret) < 0.01
assert p0["realized_outcome"] == ("up" if manual_ret > 0 else "down")

# 5) RLS: anon KHÔNG đọc ml_models/ml_predictions; authenticated đọc được
a1 = requests.get(REST + "/ml_models?select=id&limit=1", headers=anon_only, timeout=30).json()
a2 = requests.get(REST + "/ml_predictions?select=id&limit=1", headers=anon_only, timeout=30).json()
auth1 = requests.get(REST + "/ml_predictions?select=id&limit=1", headers=ha, timeout=30).json()
print(f"5) anon ml_models={len(a1)} ml_predictions={len(a2)} (mong đợi 0/0) | authenticated ml_predictions={len(auth1)}")
assert len(a1) == 0 and len(a2) == 0

# dọn dẹp
requests.delete(REST + f"/ml_models?id=eq.{mid}", headers=db._headers(), timeout=30)
f = MODELS_DIR / f"{mid}.joblib"
if f.exists():
    f.unlink()
print("\nP3.4 VERIFY: PASS")
