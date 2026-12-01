"""Export the deployed BRIDGE beam-choice network and recorded inputs, so the UI can run it in the browser.

    python scripts/build_mind.py      (writes results/mind.json and copies it to the web data)
Read-only: it never trains or changes the model. The episodes are the safety-net replay's calm and surge episodes.
Slots start at 48, where every slot has more visible cells than beams, and stop before any hand-over to the rule.
The value and power networks are not exported. Arrays are little-endian float32, base64.
"""
from __future__ import annotations

import base64
import json
import os
import shutil
import sys

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

FIRST = 48
CKPT = os.path.join(ROOT, "models", "bridge_ppo.pt")
LAYERS = ("phi.0", "phi.2", "beam.0", "beam.2")


def b64(a) -> str:
    return base64.b64encode(np.ascontiguousarray(a, dtype="<f4").tobytes()).decode()


def edit(f, cell: int, kind: str):
    """Same what-ifs as EDITS in mind.js (tests/test_mind.py compares the totals)."""
    g = f.copy()
    if kind == "forecast":
        g[cell, 12:15], g[cell, 15] = g[cell, 0], 0
    elif kind == "queue":
        g[cell, 1:4] = 0
    elif kind == "signal":
        g[cell, 4] = max(g[cell, 4] - 6 / 30, -10 / 30)
    else:
        g[cell, 10:12] = 0
    return g if np.abs(g - f).max() > 1e-6 else None


def sensitivity(net, feats, k: int) -> dict:
    """For every chosen cell in every slot: how often does each what-if cost that cell its beam?"""
    import torch
    out = {}
    with torch.no_grad():
        for kind in ("forecast", "queue", "signal", "last"):
            n = lost = 0
            for f in feats:
                for c in np.argsort(-net(torch.from_numpy(f)[None])[0][0].numpy())[:k]:
                    g = edit(f, c, kind)
                    if g is not None:
                        n += 1
                        lost += int(c not in np.argsort(-net(torch.from_numpy(g)[None])[0][0].numpy())[:k])
            out[kind] = {"n": n, "lost": lost}
    return out


def main():
    import scripts.run_experiments as rx
    from bridge.evaluate import run_episode
    from bridge.hybrid import HybridPolicy, obs_stats
    from bridge.policy import BridgePolicy, build_features
    from traffic.forecaster import prepare_forecast
    rx._init("rg", True)
    cfg = rx._W["cfg"]
    bridge = BridgePolicy(cfg, CKPT)
    mon_path = os.path.join(ROOT, "models", "hybrid_monitor.json")
    mon = json.load(open(mon_path))
    replay = json.load(open(os.path.join(ROOT, "results", "handover_replay.json")))
    sd = bridge.net.state_dict()
    layers = [{"w": b64(sd[f"{n}.weight"].numpy()), "b": b64(sd[f"{n}.bias"].numpy()), "out": sd[f"{n}.weight"].shape[0]} for n in LAYERS]
    out = {"k": cfg["scenario"]["k_beams"], "n": cfg["scenario"]["n_cells"], "layers": layers,
           "params": int(sum(sd[f"{n}.{p}"].numel() for n in LAYERS for p in ("weight", "bias"))),
           "monitor": {k: mon[k] for k in ("mu", "sd", "alpha", "tau")}, "cells": replay["cells"], "episodes": {}}
    for key in ("calm", "surge"):
        meta = replay["episodes"][key]["meta"]
        trace = rx.build_trace(meta["spec"], meta["seed"])
        trace.forecast = prepare_forecast(rx._W["fc"], trace, cfg)
        feats, stats, rows = [], [], []

        def record(obs, act, res, rec):
            stats.append([float(v) if np.isfinite(v) else None for v in obs_stats(obs)])
            if obs["t"] < FIRST or act.info["controller"] != "bridge":
                return
            f = build_features(obs, cfg, bridge.guard, bridge.link, bridge.T)
            los = f[:, 5] > 0
            assert los.sum() > out["k"] and f[los, 4].max() < 1.0      # a real choice; SNR not clipped at the top
            feats.append(f)
            rows.append({"t": int(obs["t"]), "final": np.where(res.lit)[0].tolist(), "load": np.round(obs["q_rt"] + obs["q_nrt"]).tolist()})

        r = run_episode(trace, cfg, HybridPolicy(cfg, None, mon_path, bridge=bridge), callbacks=[record])
        late = round(100 * r["rt_sla_violation_servable"], 3)
        assert late == replay["episodes"][key]["hybrid"]["final"], (key, late)   # same run as the safety-net replay
        out["episodes"][key] = {"seed": meta["seed"], "features": b64(np.stack(feats)), "slots": rows, "stats": stats,
                                "sensitivity": sensitivity(bridge.net, feats, out["k"])}
        print(key, "slots", rows[0]["t"], "to", rows[-1]["t"], "late", late, out["episodes"][key]["sensitivity"])
    path = os.path.join(ROOT, "results", "mind.json")
    with open(path, "w") as f:
        json.dump(out, f, separators=(",", ":"))
    shutil.copy(path, os.path.join(ROOT, "dashboard", "frontend", "public", "data", "mind.json"))
    print("params", out["params"], "KB", os.path.getsize(path) // 1024)


if __name__ == "__main__":
    main()
