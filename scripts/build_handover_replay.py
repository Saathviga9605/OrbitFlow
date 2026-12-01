"""Per-slot replays of the hybrid controller for the UI (results/handover_replay.json).

    python scripts/build_handover_replay.py
Three test episodes (seeds 50000+, the evaluation seeds): calm synthetic traffic, a gradual surge where the
monitor hands over mid-episode, and the recorded pass under a 6 dB worse channel. For each slot it stores the
monitor score, who was in control, the hybrid's beams, and running serviceable lateness for the hybrid,
BRIDGE alone and the simple scheduler. Uses the deployed BRIDGE seed (rg_s3) and the forecast gate.
"""
from __future__ import annotations

import copy
import json
import os
import sys

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)


def main():
    import scripts.run_experiments as rx
    from bridge.baselines import ReactiveGreedy
    from bridge.evaluate import run_episode
    from bridge.hybrid import HybridPolicy
    from traffic.forecaster import prepare_forecast
    rx._init("rg", True)
    cfg = rx._W["cfg"]
    s = cfg["scenario"]
    bridge = [b for b in rx._W["seeded"]["BRIDGE"] if "rg_s3" in getattr(b, "_ckpt", "")] or [rx._W["seeded"]["BRIDGE"][2]]
    mon = os.path.join(ROOT, "models", "hybrid_monitor.json")
    tau = json.load(open(mon))["tau"]
    hy = HybridPolicy(cfg, None, mon, bridge=bridge[0])
    pols = {"hybrid": hy, "bridge": bridge[0], "reactive": ReactiveGreedy(s["n_cells"], s["k_beams"], s["p_max_w"])}

    def episode(spec, seed):
        c = copy.deepcopy(cfg)
        t = rx.build_trace(spec, seed)
        t.forecast = prepare_forecast(rx._W["fc"], t, c)
        out = {}
        for n, p in pols.items():
            score, ctrl = [], []
            cb = [lambda o, a, r, rec: (score.append(round(a.info.get("ood_score", 0.0), 3)), ctrl.append(a.info.get("controller")))] if n == "hybrid" else None
            r = run_episode(t, c, p, keep_records=True, callbacks=cb)
            H = r["history"]
            late = np.cumsum([h["rt_late_servable"] for h in H]); srv = np.cumsum([h["servable"] for h in H])
            out[n] = {"late_pct": np.round(100 * late / np.maximum(srv, 1), 3).tolist(), "final": round(100 * r["rt_sla_violation_servable"], 3)}
            if n == "hybrid":
                out[n].update(score=score, ctrl=ctrl, lit=[np.where(h["lit"])[0].tolist() for h in H],
                              power=[np.round(h["power"], 1).tolist() for h in H], load=[np.round(h["q_rt"] + h["q_nrt"], 0).tolist() for h in H])
        return out

    eps = {}
    picks = [("calm", dict(kind="normal"), None), ("surge", dict(kind="event_surge"), "mid"), ("storm", dict(pass_="dynamic", channel=-6), None)]
    for key, spec, want in picks:
        for seed in range(50000, 50100):
            e = episode(spec, seed)
            ctrl = e["hybrid"]["ctrl"]
            first = ctrl.index("rule") if "rule" in ctrl else None
            ok = (want == "mid" and first is not None and 30 <= first <= 85) or (want is None and (key != "calm" or first is None))
            if ok:
                e["meta"] = {"seed": seed, "handover_slot": first, "spec": spec}
                eps[key] = e
                print(key, seed, "handover", first, {n: e[n]["final"] for n in pols}, flush=True)
                break
    cells = json.load(open(os.path.join(ROOT, "results", "flood_replay.json")))["cells"]
    json.dump({"tau": tau, "cells": cells, "episodes": eps}, open(os.path.join(ROOT, "results", "handover_replay.json"), "w"), separators=(",", ":"))


if __name__ == "__main__":
    main()
