"""OrbitFlow hybrid controller: BRIDGE by default, the hand-written rule when conditions leave BRIDGE's training range.

An out-of-distribution (OOD) monitor tracks three per-slot telemetry statistics the controller already sees:
line-of-sight fraction, mean channel gain over LOS cells (dB), and log total demand. Each is z-scored against
its per-slot mean/std over TRAINING-split episodes. The running score is an EWMA of the largest |z|. When it
crosses the threshold, control latches to the rule for the rest of the episode.

The threshold is the 99th percentile of the episode-max score on held-out training-split episodes
(1% false-alarm rate on in-distribution traffic). No validation or test stress condition is used to set it.
Fit with: python scripts/fit_hybrid.py
"""
from __future__ import annotations

import json

import numpy as np

from bridge.baselines import Action, Policy
from bridge.policy import BridgePolicy, HeuristicPredictive


def obs_stats(obs: dict) -> np.ndarray:
    los = np.asarray(obs["los"], float)
    lf = los.mean()
    g = np.asarray(obs["gain_obs"], float)
    gdb = float(np.mean(10 * np.log10(np.maximum(g[los > 0], 1e-30)))) if lf > 0 else np.nan
    return np.array([lf, gdb, np.log1p(float(np.sum(obs["rate_obs"])))])


class OODMonitor:
    def __init__(self, ref: dict):
        self.mu, self.sd = np.asarray(ref["mu"], float), np.asarray(ref["sd"], float)
        self.alpha, self.tau = ref["alpha"], ref["tau"]
        self.reset()

    def reset(self):
        self.score, self.tripped, self.trip_slot = 0.0, False, None

    def update(self, obs: dict) -> float:
        t = min(int(obs["t"]), len(self.mu) - 1)
        z = np.abs((obs_stats(obs) - self.mu[t]) / self.sd[t])
        z = float(np.nanmax(z)) if np.isfinite(z).any() else 0.0
        self.score = (1 - self.alpha) * self.score + self.alpha * z
        if not self.tripped and self.score > self.tau:
            self.tripped, self.trip_slot = True, int(obs["t"])
        return self.score


class HybridPolicy(Policy):
    name = "OrbitFlow hybrid"

    def __init__(self, cfg: dict, ckpt: str, monitor_path: str, bridge: BridgePolicy | None = None):
        self.bridge = bridge or BridgePolicy(cfg, ckpt)
        self.rule = HeuristicPredictive(cfg)
        with open(monitor_path) as f:
            self.mon = OODMonitor(json.load(f))
        self.rule_slots = 0

    def reset(self):
        self.bridge.reset()
        self.rule.reset()
        self.mon.reset()
        self.rule_slots = 0

    def act(self, obs: dict) -> Action:
        self.mon.update(obs)
        if self.mon.tripped:
            self.rule_slots += 1
            a = self.rule.act(obs)
        else:
            a = self.bridge.act(obs)
        a.info = {**(a.info or {}), "controller": "rule" if self.mon.tripped else "bridge", "ood_score": self.mon.score}
        return a
