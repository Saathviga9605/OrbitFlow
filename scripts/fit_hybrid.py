"""Fit the hybrid controller's OOD monitor from TRAINING-split episodes only (models/hybrid_monitor.json).

    python scripts/fit_hybrid.py [--alpha 0.2] [--q 99]
Half the training episodes give the per-slot reference mean/std; the other half set the threshold as the q-th
percentile of each episode's peak EWMA score (q=99 -> 1% false alarms on in-distribution traffic).
"""
from __future__ import annotations

import argparse
import json
import os
import sys

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

from utils.config import REAL_TRACE, load_config  # noqa: E402


def collect(t, cfg):
    from bridge.baselines import ReactiveGreedy
    from bridge.evaluate import run_episode
    from bridge.hybrid import obs_stats
    s = cfg["scenario"]
    rows = []
    run_episode(t, cfg, ReactiveGreedy(s["n_cells"], s["k_beams"], s["p_max_w"]), callbacks=[lambda o, a, r, rec: rows.append((o["t"], obs_stats(o)))])
    return rows


def main(alpha=0.2, q=99.0):
    from traffic.dataset import load_trace
    from traffic.generator import make_trace
    from traffic.splits import create_splits
    cfg = load_config()
    base = load_trace(REAL_TRACE)
    eps = create_splits(n_per_kind=120, random_seed=cfg["seed"]).train_episodes
    eps = eps[::2]                                         # 420 episodes is plenty; keeps the fit quick
    fit, cal = eps[0::2], eps[1::2]
    T = base.rate.shape[0]
    acc = [[] for _ in range(T)]
    for e in fit:
        for t, v in collect(make_trace(e["kind"], base, e["seed"]), cfg):
            acc[min(t, T - 1)].append(v)
    mu = np.array([np.nanmean(a, 0) if a else [np.nan] * 3 for a in acc])
    sd = np.array([np.nanstd(a, 0) if a else [np.nan] * 3 for a in acc])
    floor = np.nanmedian(sd, 0) * 0.5 + 1e-3                 # avoid near-zero std on deterministic slots (e.g. LOS fraction)
    sd = np.maximum(np.nan_to_num(sd, nan=1.0), floor)
    mu = np.nan_to_num(mu, nan=0.0)
    ref = {"mu": mu.tolist(), "sd": sd.tolist(), "alpha": alpha, "tau": 0.0}
    peaks = []
    for e in cal:
        peaks.append(_peak(ref, collect(make_trace(e["kind"], base, e["seed"]), cfg)))
    ref["tau"] = float(np.percentile(peaks, q))
    ref["meta"] = {"fit_episodes": len(fit), "calibration_episodes": len(cal), "quantile": q, "stats": ["los_fraction", "mean_gain_db_los", "log1p_total_rate"],
                   "source": "training split only (traffic.splits seed cfg['seed'])"}
    with open(os.path.join(ROOT, "models", "hybrid_monitor.json"), "w") as f:
        json.dump(ref, f)
    print("tau", round(ref["tau"], 3), "median peak", round(float(np.median(peaks)), 3))


def _peak(ref, rows):
    mu, sd, a = np.asarray(ref["mu"]), np.asarray(ref["sd"]), ref["alpha"]
    s, best = 0.0, 0.0
    for t, v in rows:
        t = min(t, len(mu) - 1)
        z = np.abs((v - mu[t]) / sd[t])
        z = float(np.nanmax(z)) if np.isfinite(z).any() else 0.0
        s = (1 - a) * s + a * z
        best = max(best, s)
    return best


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--alpha", type=float, default=0.2)
    ap.add_argument("--q", type=float, default=99.0)
    a = ap.parse_args()
    main(a.alpha, a.q)
