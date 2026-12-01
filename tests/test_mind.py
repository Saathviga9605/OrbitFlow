"""'Inside the AI's mind' runs BRIDGE and the monitor in JavaScript. Both must match the Python originals."""
import base64
import json
import os
import shutil
import subprocess

import numpy as np
import pytest
import torch

from bridge.hybrid import OODMonitor
from bridge.policy import BridgeNet
from utils.config import ROOT, load_config

pytestmark = pytest.mark.skipif(shutil.which("node") is None, reason="node not installed")
CHANGES = [{"demand": 1, "db": 0, "from": 60}, {"demand": 1.6, "db": 0, "from": 60},
           {"demand": 1, "db": -6, "from": 60}, {"demand": 0.5, "db": 6, "from": 60}]
SCRIPT = """
import fs from 'fs';
import { loadMind, featuresAt, rankCells, scoreCells, runMonitor, whatIf, WHAT_IFS } from './dashboard/frontend/src/mind.js';
const m = loadMind(JSON.parse(fs.readFileSync('results/mind.json', 'utf8')));
const out = { z: {}, edited: [], mon: {}, sens: {} };
for (const [k, e] of Object.entries(m.episodes)) {
  out.z[k] = e.slots.map((_, i) => scoreCells(m, featuresAt(m, k, i)));
  out.sens[k] = Object.fromEntries(WHAT_IFS.map((w) => [w, { n: 0, lost: 0 }]));
  e.slots.forEach((_, i) => {
    const f = featuresAt(m, k, i);
    for (const c of rankCells(m, f).order.slice(0, m.k)) for (const w of WHAT_IFS) {
      const g = whatIf(f, c, w);
      if (g) { out.sens[k][w].n += 1; if (rankCells(m, g).order.indexOf(c) >= m.k) out.sens[k][w].lost += 1; }
    }
  });
  out.mon[k] = CHANGES.map((o) => runMonitor(m.monitor, e.stats, o));
}
const f = featuresAt(m, 'calm', 20);
for (const kind of WHAT_IFS) for (let c = 0; c < m.n; c++) {
  const g = whatIf(f, c, kind);
  if (g) out.edited.push({ kind, c, f: [...g], z: scoreCells(m, g) });
}
console.log(JSON.stringify(out));
"""


@pytest.fixture(scope="module")
def js():
    path = os.path.join(ROOT, "_mind_check.mjs")
    with open(path, "w") as f:
        f.write(SCRIPT.replace("CHANGES", json.dumps(CHANGES)))
    try:
        return json.loads(subprocess.check_output(["node", path], cwd=ROOT, text=True))
    finally:
        os.remove(path)


@pytest.fixture(scope="module")
def mind():
    with open(os.path.join(ROOT, "results", "mind.json")) as f:
        return json.load(f)


@pytest.fixture(scope="module")
def net():
    n = BridgeNet(dirichlet_offset=load_config()["bridge"]["dirichlet_offset"])
    n.load_state_dict(torch.load(os.path.join(ROOT, "models", "bridge_ppo.pt"), map_location="cpu", weights_only=True))
    return n.eval()


def features(mind, ep):
    return np.frombuffer(base64.b64decode(mind["episodes"][ep]["features"]), "<f4").reshape(-1, mind["n"], 19).copy()


def test_js_scores_and_beams_match_the_deployed_model(js, mind, net):
    for ep in mind["episodes"]:
        f = features(mind, ep)
        with torch.no_grad():
            z = net(torch.from_numpy(f))[0].numpy()
        got = np.array(js["z"][ep])
        assert got.shape == z.shape
        assert np.abs(got - z)[f[:, :, 5] > 0].max() < 1e-4
        for a, b in zip(got, z):
            assert set(np.argsort(-a)[: mind["k"]]) == set(np.argsort(-b)[: mind["k"]])


def test_what_ifs_edit_one_cell_and_match_the_model(js, mind, net):
    base = features(mind, "calm")[20]
    allowed = {"forecast": {12, 13, 14, 15}, "queue": {1, 2, 3}, "signal": {4}, "last": {10, 11}}
    assert {e["kind"] for e in js["edited"]} == set(allowed)
    for e in js["edited"]:
        f = np.array(e["f"], dtype=np.float32).reshape(base.shape)
        rows, cols = np.nonzero(f != base)
        assert set(rows) == {e["c"]} and set(cols) <= allowed[e["kind"]]
        with torch.no_grad():
            z = net(torch.from_numpy(f)[None])[0][0].numpy()
        assert np.abs(np.array(e["z"]) - z)[f[:, 5] > 0].max() < 1e-4


def test_sensitivity_totals_match(js, mind):
    for ep, e in mind["episodes"].items():
        assert js["sens"][ep] == e["sensitivity"]


def test_js_monitor_matches_python(js, mind):
    with open(os.path.join(ROOT, "results", "handover_replay.json")) as f:
        replay = json.load(f)
    for ep, e in mind["episodes"].items():
        recorded = replay["episodes"][ep]["hybrid"]
        assert np.allclose(js["mon"][ep][0]["score"], recorded["score"], atol=6e-4)
        assert js["mon"][ep][0]["ctrl"] == recorded["ctrl"]
        for change, got in zip(CHANGES, js["mon"][ep]):
            mon = OODMonitor(mind["monitor"])
            for t, (los, gain, log_rate) in enumerate(e["stats"]):
                on = t >= change["from"]
                visible = np.zeros(mind["n"])
                visible[: round(los * mind["n"])] = 1
                g = 1.0 if gain is None else 10 ** ((gain + (change["db"] if on else 0)) / 10)
                rate = np.expm1(log_rate) * (change["demand"] if on else 1)
                score = mon.update({"t": t, "los": visible, "gain_obs": np.full(mind["n"], g), "rate_obs": np.array([rate])})
                assert abs(score - got["score"][t]) < 1e-6
                assert got["ctrl"][t] == ("rule" if mon.tripped else "bridge")
