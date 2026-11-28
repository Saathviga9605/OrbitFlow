"""Hybrid controller: OOD monitor behaviour and action validity."""
import json
import os

import numpy as np
import pytest

from bridge.evaluate import run_episode
from bridge.hybrid import HybridPolicy, OODMonitor, obs_stats
from traffic.dataset import load_trace
from traffic.generator import make_trace
from utils.config import REAL_TRACE, ROOT, load_config

MON = os.path.join(ROOT, "models", "hybrid_monitor.json")
CKPT = os.path.join(ROOT, "models", "bridge_ppo.pt")
pytestmark = pytest.mark.skipif(not (os.path.exists(MON) and os.path.exists(CKPT)), reason="hybrid monitor or BRIDGE checkpoint not built")


def _ref(T=5):
    return {"mu": [[0.5, -100.0, 5.0]] * T, "sd": [[0.1, 2.0, 0.5]] * T, "alpha": 0.5, "tau": 2.0}


def _obs(t, lf=0.5, gdb=-100.0, rate=np.expm1(5.0)):
    n = 10
    los = np.zeros(n)
    los[: int(round(lf * n))] = 1
    return {"t": t, "los": los, "gain_obs": np.full(n, 10 ** (gdb / 10)), "rate_obs": np.full(n, rate / n)}


def test_obs_stats_matches_definition():
    s = obs_stats(_obs(0))
    assert s[0] == pytest.approx(0.5) and s[1] == pytest.approx(-100.0) and s[2] == pytest.approx(5.0)


def test_monitor_stays_quiet_in_distribution_and_latches_out_of_it():
    m = OODMonitor(_ref())
    for t in range(5):
        m.update(_obs(t))
    assert not m.tripped
    m.update(_obs(0, lf=0.0))           # LOS fraction 5 sd away: EWMA 0.5 * 5 = 2.5 > tau
    assert m.tripped and m.trip_slot == 0
    m.update(_obs(2))                   # latches: back in range does not hand control back
    assert m.tripped
    m.reset()
    assert not m.tripped and m.score == 0.0


def test_threshold_came_from_training_split_only():
    ref = json.load(open(MON))
    assert "training split" in ref["meta"]["source"] and ref["meta"]["quantile"] == 99.0 and ref["tau"] > 0


def test_hybrid_actions_are_valid_and_controller_is_reported():
    cfg = load_config()
    s = cfg["scenario"]
    h = HybridPolicy(cfg, CKPT, MON)
    seen = []
    t = make_trace("normal", load_trace(REAL_TRACE), 4242)
    run_episode(t, cfg, h, callbacks=[lambda o, a, r, rec: seen.append((a.lit.sum(), a.power.sum(), a.info["controller"]))])
    assert seen and all(k == s["k_beams"] and p <= s["p_max_w"] + 1e-6 for k, p, _ in seen)
    assert {c for *_, c in seen} <= {"bridge", "rule"}
