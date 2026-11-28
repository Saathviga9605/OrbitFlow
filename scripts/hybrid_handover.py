"""How often the hybrid's OOD monitor hands control to the rule, per test condition (results/hybrid_handover.json).

    python scripts/hybrid_handover.py [--n 20]
Uses the same episode seeds as run_experiments (50000+) and all five BRIDGE training seeds.
"""
from __future__ import annotations

import argparse
import copy
import json
import os
import sys

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)


def main(n=20):
    import scripts.run_experiments as rx
    from bridge.evaluate import run_episode
    from bridge.hybrid import HybridPolicy
    from traffic.forecaster import prepare_forecast
    rx._init("rg", True)
    cfg = rx._W["cfg"]
    mon = os.path.join(ROOT, "models", "hybrid_monitor.json")
    hs = [HybridPolicy(cfg, None, mon, bridge=b) for b in rx._W["seeded"]["BRIDGE"]]
    out = {"meta": {"episodes": n, "training_seeds": len(hs), "tau": json.load(open(mon))["tau"]}, "conditions": {}}
    for name, spec in rx.SPECS.items():
        trips, share, first = [], [], []
        for i in range(n):
            c = copy.deepcopy(cfg)
            c["queues"]["init_backlog_ms"] = spec.get("backlog") or c["queues"]["init_backlog_ms"]
            t = rx.build_trace(spec, 50000 + i)
            t.forecast = prepare_forecast(rx._W["fc"], t, c)
            for h in hs:
                run_episode(t, c, h)
                trips.append(h.mon.tripped)
                share.append(h.rule_slots / t.rate.shape[0])
                if h.mon.tripped:
                    first.append(h.mon.trip_slot)
        out["conditions"][name] = {"handover_rate": float(np.mean(trips)), "rule_share": float(np.mean(share)),
                                   "median_handover_slot": float(np.median(first)) if first else None}
        print(name, out["conditions"][name], flush=True)
    json.dump(out, open(os.path.join(ROOT, "results", "hybrid_handover.json"), "w"), indent=1)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--n", type=int, default=20)
    main(ap.parse_args().n)
