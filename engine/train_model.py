"""Step P3.4 — Train model ML dự báo xu hướng (walk-forward, chống overfit/leakage).

- Time-series walk-forward 3 fold mở rộng, EMBARGO = horizon (chống rò rỉ nhãn ở ranh giới).
- Metric NGOÀI MẪU: accuracy, AUC, so baseline (majority + momentum), và lợi suất forward
  của nhóm dự báo 'up' vs buy-hold.
- beats_baseline = AUC>0.53 & accuracy>baseline & strategy_fwd > buyhold_fwd.
  Chỉ khi beats_baseline → status='validated' (mới được sinh prediction ở ml_predict).
- Lưu model (joblib) theo id để ml_predict dùng lại. Log seed để tái lập.

Dùng:
    python train_model.py --horizon 10 --group VN30 --seed 42
"""
from __future__ import annotations

import argparse
import json
from datetime import date
from pathlib import Path

import joblib
import numpy as np
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.metrics import accuracy_score, roc_auc_score

import config
import db
import ml_features as mf
from data_sources import get_data_source

MODELS_DIR = Path(__file__).resolve().parent / "models"


def _make_model(seed: int) -> HistGradientBoostingClassifier:
    return HistGradientBoostingClassifier(
        max_depth=3, learning_rate=0.05, max_iter=200,
        l2_regularization=1.0, random_state=seed,
    )


def _walk_forward(df, horizon: int, seed: int) -> dict:
    dates = sorted(df["date"].unique())
    n = len(dates)
    edges = [int(n * f) for f in (0.55, 0.70, 0.85, 1.00)]
    y_true, y_score, fwd, mom = [], [], [], []
    folds = 0
    for k in range(3):
        lo, hi = edges[k], edges[k + 1]
        test_dates = set(dates[lo:hi])
        train_hi = max(lo - horizon, 0)               # embargo = horizon
        train_dates = set(dates[:train_hi])
        tr = df[df["date"].isin(train_dates)]
        te = df[df["date"].isin(test_dates)]
        if len(tr) < 1000 or len(te) < 200:
            continue
        m = _make_model(seed)
        m.fit(tr[mf.FEATURE_COLS], tr["label"])
        s = m.predict_proba(te[mf.FEATURE_COLS])[:, 1]
        y_true.extend(te["label"].tolist())
        y_score.extend(s.tolist())
        fwd.extend(te["fwd_return"].tolist())
        mom.extend(te["mom_20"].tolist())
        folds += 1

    y_true = np.array(y_true); y_score = np.array(y_score)
    fwd = np.array(fwd); mom = np.array(mom)
    if len(y_true) < 200:
        raise RuntimeError("Quá ít mẫu OOS để đánh giá.")

    y_pred = (y_score > 0.5).astype(float)
    up_rate = float(y_true.mean())
    baseline_majority = max(up_rate, 1 - up_rate)
    # baseline momentum: dự đoán up nếu mom_20 > 0
    mom_pred = (mom > 0).astype(float)
    valid = ~np.isnan(mom)
    baseline_momentum = float(accuracy_score(y_true[valid], mom_pred[valid])) if valid.any() else baseline_majority

    acc = float(accuracy_score(y_true, y_pred))
    auc = float(roc_auc_score(y_true, y_score)) if len(set(y_true.tolist())) > 1 else 0.5
    # "chiến lược" theo dự báo: lợi suất forward TB của nhóm score>0.5 vs buy-hold (toàn bộ)
    long_mask = y_score > 0.5
    strat_fwd = float(np.nanmean(fwd[long_mask])) if long_mask.any() else 0.0
    buyhold_fwd = float(np.nanmean(fwd))

    baseline = max(baseline_majority, baseline_momentum)
    beats = (auc > 0.53) and (acc > baseline + 0.005) and (strat_fwd > buyhold_fwd)

    return {
        "oos_samples": int(len(y_true)), "oos_folds": folds,
        "accuracy": round(acc, 4), "auc": round(auc, 4),
        "baseline_majority": round(baseline_majority, 4),
        "baseline_momentum": round(baseline_momentum, 4),
        "baseline": round(baseline, 4),
        "strategy_fwd_return_pct": round(strat_fwd * 100, 4),
        "buyhold_fwd_return_pct": round(buyhold_fwd * 100, 4),
        "up_rate": round(up_rate, 4),
        "beats_baseline": bool(beats),
    }


def main() -> None:
    config.require_credentials()
    ap = argparse.ArgumentParser()
    ap.add_argument("--horizon", type=int, default=10)
    ap.add_argument("--group", default="VN30")
    ap.add_argument("--seed", type=int, default=42)
    ap.add_argument("--name", default=None)
    args = ap.parse_args()

    symbols = get_data_source().group_symbols(args.group)
    print(f"[train] {args.group} {len(symbols)} mã | horizon {args.horizon} | seed {args.seed}")
    full = mf.build_dataset(symbols, args.horizon)
    df = full.dropna(subset=["label"]).copy()
    df = df.sort_values("date").reset_index(drop=True)
    print(f"[train] {len(df)} mẫu có nhãn | {len(mf.FEATURE_COLS)} feature")

    metrics = _walk_forward(df, args.horizon, args.seed)
    print(f"[train] OOS: acc={metrics['accuracy']} auc={metrics['auc']} "
          f"baseline={metrics['baseline']} | strat_fwd={metrics['strategy_fwd_return_pct']}% "
          f"vs buyhold={metrics['buyhold_fwd_return_pct']}% | beats={metrics['beats_baseline']}")

    # model production: train trên TOÀN BỘ mẫu có nhãn
    final = _make_model(args.seed)
    final.fit(df[mf.FEATURE_COLS], df["label"])

    name = args.name or f"HGB {args.group} h{args.horizon} ({mf.FEATURE_SET_VERSION})"
    status = "validated" if metrics["beats_baseline"] else "experimental"
    row = {
        "name": name, "algo": "hist_gradient_boosting",
        "feature_set_version": mf.FEATURE_SET_VERSION, "horizon": args.horizon,
        "universe": args.group, "trained_from": str(df["date"].min()),
        "trained_to": str(df["date"].max()), "n_samples": int(len(df)),
        "n_features": len(mf.FEATURE_COLS), "seed": args.seed,
        "oos_metric_json": metrics, "beats_baseline": metrics["beats_baseline"],
        "status": status,
        "note": f"walk-forward {metrics['oos_folds']} fold, embargo={args.horizon}.",
    }
    import requests
    resp = requests.post(f"{config.SUPABASE_URL}/rest/v1/ml_models",
                         headers={**db._headers(), "Prefer": "return=representation"},
                         data=json.dumps(row), timeout=60)
    resp.raise_for_status()
    mid = resp.json()[0]["id"]

    MODELS_DIR.mkdir(exist_ok=True)
    joblib.dump({"model": final, "features": mf.FEATURE_COLS,
                 "feature_set_version": mf.FEATURE_SET_VERSION, "horizon": args.horizon},
                MODELS_DIR / f"{mid}.joblib")

    print(f"[train] model {mid[:8]} -> status={status} | lưu models/{mid}.joblib")
    print(f"[train] {'✅ VALIDATED — sẽ sinh prediction' if status=='validated' else '⚠️ EXPERIMENTAL — KHÔNG sinh prediction (chưa vượt baseline)'}")


if __name__ == "__main__":
    main()
