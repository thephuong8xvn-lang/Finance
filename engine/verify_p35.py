"""Verify P3.5 E2E: ML validated -> chiến lược ML -> signals -> scorecard/leaderboard,
gác experimental, drift đọc được, RLS."""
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
tb = login("test-phase1b@gmail.com", "Test123456!")
ha = {"apikey": ANON, "Authorization": f"Bearer {ta}", "Content-Type": "application/json"}
hb = {"apikey": ANON, "Authorization": f"Bearer {tb}", "Content-Type": "application/json"}


def cleanup():
    for s in db.fetch_all("strategies", "select=id&config_json->>kind=eq.ml"):
        requests.delete(REST + f"/signals?strategy_id=eq.{s['id']}", headers=db._headers(), timeout=30)
        requests.delete(REST + f"/strategies?id=eq.{s['id']}", headers=db._headers(), timeout=30)
    for m in db.fetch_all("ml_models", "select=id&name=eq.VERIFY_P35"):
        requests.delete(REST + f"/ml_models?id=eq.{m['id']}", headers=db._headers(), timeout=30)
        f = MODELS_DIR / f"{m['id']}.joblib"
        if f.exists():
            f.unlink()


cleanup()

# 1) train model -> experimental
import train_model
sys.argv = ["train_model", "--horizon", "10", "--group", "VN30", "--seed", "11", "--name", "VERIFY_P35"]
train_model.main()
m = db.fetch_all("ml_models", "select=id,status,oos_metric_json&name=eq.VERIFY_P35&order=created_at.desc&limit=1")[0]
mid = m["id"]
print(f"1) model {mid[:8]} status={m['status']}")

# 2) experimental -> generate_ml_signals KHÔNG tạo chiến lược/tín hiệu ML
import ml_predict, generate_ml_signals
sys.argv = ["generate_ml_signals"]
generate_ml_signals.main()
ml_strats = db.fetch_all("strategies", f"select=id&config_json->>ml_model_id=eq.{mid}")
print(f"2) experimental -> chiến lược ML: {len(ml_strats)} (mong đợi 0)")
assert len(ml_strats) == 0

# 3) force-validate -> ml_predict (phiên cũ) -> generate_ml_signals tạo chiến lược + signals
db.patch("ml_models", f"id=eq.{mid}", {"status": "validated"})
sys.argv = ["ml_predict", "--date", "2026-04-15"]
ml_predict.main()
sys.argv = ["generate_ml_signals"]
generate_ml_signals.main()
strat = db.fetch_all("strategies", f"select=id,code,owner_type,config_json&config_json->>ml_model_id=eq.{mid}")
assert strat, "chưa tạo chiến lược ML"
sid = strat[0]["id"]
sigs = db.fetch_all("signals", f"select=id,signal_type,trigger_date&strategy_id=eq.{sid}")
print(f"3) chiến lược ML {strat[0]['code']} (owner={strat[0]['owner_type']}, kind={strat[0]['config_json'].get('kind')}) | {len(sigs)} tín hiệu")
assert strat[0]["owner_type"] == "system" and strat[0]["config_json"]["kind"] == "ml"
assert len(sigs) > 0 and all(s["signal_type"] == "buy" for s in sigs)

# 4) evaluate_signals -> signal_performance + scorecard; ML lên leaderboard
import evaluate_signals
sys.argv = ["evaluate_signals"]
evaluate_signals.main()
perf = db.fetch_all("signal_performance", f"select=signal_id&strategy_id=eq.{sid}&evaluation_horizon_days=eq.10")
sc = db.fetch_all("strategy_scorecard", f"select=strategy_id,live_win_rate,live_avg_return,rank,total_signals&strategy_id=eq.{sid}")
print(f"4) signal_performance(h10) cho ML: {len(perf)} | scorecard: {sc[0] if sc else 'THIẾU'}")
assert len(perf) > 0
assert sc and sc[0]["rank"] is not None and sc[0]["total_signals"] > 0
assert sc[0]["live_avg_return"] is not None

# 5) drift đọc được: OOS accuracy vs live_win_rate
oos_acc = m["oos_metric_json"]["accuracy"] * 100
live_wr = float(sc[0]["live_win_rate"]) if sc[0]["live_win_rate"] is not None else None
print(f"5) drift: OOS acc={round(oos_acc,1)}% vs live win rate={live_wr}% -> lệch {round(oos_acc-(live_wr or 0),1)} điểm (UI cảnh báo nếu >10)")
assert live_wr is not None

# 6) ML xếp hạng cùng các chiến lược khác trên leaderboard (authenticated đọc)
board = requests.get(REST + "/strategy_scorecard?select=strategy_id,rank,strategies(code,config_json)&order=rank", headers=ha, timeout=30).json()
ml_on_board = [b for b in board if b["strategy_id"] == sid]
print(f"6) leaderboard {len(board)} chiến lược | ML có mặt: {len(ml_on_board)==1} | rank ML: {ml_on_board[0]['rank'] if ml_on_board else '—'}")
assert len(ml_on_board) == 1

# 7) RLS: user B (authenticated) cũng thấy chiến lược ML hệ thống + scorecard (như chiến lược thường); anon thì không
rb = requests.get(REST + f"/strategies?id=eq.{sid}&select=id", headers=hb, timeout=30).json()
ra = requests.get(REST + f"/strategy_scorecard?strategy_id=eq.{sid}&select=strategy_id", headers={"apikey": ANON}, timeout=30).json()
print(f"7) user B thấy chiến lược ML: {len(rb)} (mong đợi 1, vì là hệ thống) | anon thấy scorecard: {len(ra)} (mong đợi 0)")
assert len(rb) == 1 and len(ra) == 0

cleanup()
print("\nP3.5 VERIFY: PASS")
