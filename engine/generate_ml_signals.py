"""Step P3.5 — Bọc model ML validated thành "chiến lược" nguồn ML và sinh `signals`.

Mỗi model status='validated' được gắn 1 strategy hệ thống (code ML_<id8>, config_json
chứa ml_model_id + score_threshold). Dự báo 'up' với score ≥ ngưỡng → ghi signals
(signal_type='buy'). Từ đây đi qua đúng đường ống P2.7: evaluate_signals →
signal_performance → strategy_scorecard → leaderboard. ML cạnh tranh theo hiệu suất THỰC.

Dùng:
    python generate_ml_signals.py
"""
from __future__ import annotations

import json
from datetime import date, timedelta

import config
import db

DEFAULT_THRESHOLD = 0.5


def _ensure_strategy(model: dict) -> dict:
    """Tìm/ tạo strategy hệ thống gắn với model. Trả strategy dict."""
    existing = db.fetch_all(
        "strategies",
        f"select=id,code,config_json,status&config_json->>ml_model_id=eq.{model['id']}",
    )
    if existing:
        return existing[0]
    cfg = {"kind": "ml", "ml_model_id": model["id"], "score_threshold": DEFAULT_THRESHOLD,
           "horizon": model["horizon"]}
    row = {
        "code": f"ML_{model['id'][:8].upper()}",
        "name": f"ML · {model['name']}",
        "description": f"Chiến lược nguồn ML (model {model['name']}). Tín hiệu từ dự báo xu hướng, cạnh tranh trên bảng xếp hạng theo hiệu suất thực.",
        "owner_type": "system", "owner_user_id": None,
        "config_json": cfg, "layers": ["ml"], "status": "live", "is_public": True,
    }
    import requests
    r = requests.post(f"{config.SUPABASE_URL}/rest/v1/strategies",
                      headers={**db._headers(), "Prefer": "return=representation"},
                      data=json.dumps(row), timeout=30)
    r.raise_for_status()
    print(f"[mlsig] tạo strategy ML {r.json()[0]['code']} cho model {model['id'][:8]}")
    return r.json()[0]


def _conf(score: float) -> str:
    return "high" if score >= 0.6 else "medium" if score >= 0.55 else "low"


def main() -> None:
    config.require_credentials()
    models = db.fetch_all("ml_models", "select=id,name,horizon&status=eq.validated")
    if not models:
        print("[mlsig] không có model validated.")
        return

    latest = max(r["date"] for r in db.fetch_all("price_history", "select=date&order=date.desc&limit=1"))
    active_cutoff = (date.fromisoformat(latest) - timedelta(days=30)).isoformat()

    total = 0
    for model in models:
        strat = _ensure_strategy(model)
        thr = float((strat.get("config_json") or {}).get("score_threshold", DEFAULT_THRESHOLD))
        preds = db.fetch_all(
            "ml_predictions",
            f"select=symbol,date,pred_score,pred_direction,horizon"
            f"&model_id=eq.{model['id']}&pred_direction=eq.up&pred_score=gte.{thr}",
        )
        if not preds:
            print(f"[mlsig] model {model['id'][:8]}: 0 dự báo ≥ ngưỡng {thr}")
            continue

        # giá đóng cửa tại ngày dự báo (price_at_signal)
        syms = sorted({p["symbol"] for p in preds})
        dts = sorted({str(p["date"]) for p in preds})
        ssql = ",".join(syms)
        px = {}
        for r in db.fetch_all("price_history",
                              f"select=symbol,date,close&symbol=in.({ssql})&date=in.({','.join(dts)})"):
            px[(r["symbol"], r["date"])] = float(r["close"]) if r["close"] is not None else None

        rows = []
        for p in preds:
            score = float(p["pred_score"])
            d = str(p["date"])
            rows.append({
                "strategy_id": strat["id"], "symbol": p["symbol"], "signal_type": "buy",
                "trigger_date": d, "price_at_signal": px.get((p["symbol"], d)),
                "confidence": _conf(score),
                "rationale": f"Model ML dự báo TĂNG (score {score:.2f}) cho {p['horizon']} phiên tới.",
                "snapshot_json": {"ml_score": score, "ml_model_id": model["id"], "pred_direction": "up"},
                "status": "active" if d >= active_cutoff else "expired",
            })
        n = db.upsert("signals", rows, on_conflict="strategy_id,symbol,trigger_date,signal_type")
        total += n
        print(f"[mlsig] model {model['id'][:8]} ({strat['code']}): {n} tín hiệu ML")

    print(f"[mlsig] xong: {total} tín hiệu ML.")


if __name__ == "__main__":
    main()
