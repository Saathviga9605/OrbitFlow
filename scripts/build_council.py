"""Record policy-council runs for the UI, so the page works without a key or internet (results/council.json).

    python scripts/build_council.py [--only 0,2]
Needs OPENROUTER_API_KEY (environment or .env). Each run is a real language-model run, stored with its model, date,
verification results and full trace. The UI labels these as recorded.
"""
from __future__ import annotations

import argparse
import json
import os
import shutil
import sys
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

PRESETS = [
    {"id": "cap", "slot": 52, "question": "The 22 W border power cap now applies to the flooded emergency cells 23 and 24. "
     "Should the operator exceed the cap to keep emergency traffic flowing, and who decides?"},
    {"id": "data", "slot": 30, "question": "A flood has been declared. May the operator use cell-level demand telemetry and "
     "forecasts to prioritise the flooded cells, and how long may it keep the per-decision audit logs?"},
    {"id": "handover", "slot": 70, "question": "The AI beam scheduler handed control to a fixed rule because live conditions looked "
     "unlike its training data. What human oversight, transparency and accountability should apply to this automated decision?"},
]


def main(only=None):
    from agents.council import convene
    from rag.retriever import KnowledgeBase
    from scenarios.flood_relief import build
    from traffic.dataset import load_trace
    from utils.config import REAL_TRACE, load_config
    kb = KnowledgeBase(load_config())
    _, feed = build(load_trace(REAL_TRACE), {}, 42)
    path = os.path.join(ROOT, "results", "council.json")
    old = json.load(open(path, encoding="utf8")) if os.path.exists(path) else {"runs": {}}
    events = [{"slot": e.slot, "kind": e.kind, "audience": e.audience, "text": e.description} for e in feed.events]
    out = {"events": events, "presets": PRESETS, "runs": old.get("runs", {})}
    for i, p in enumerate(PRESETS):
        if only is not None and i not in only:
            continue
        r = convene(kb, feed, p["question"], p["slot"], audit_path=os.path.join(ROOT, "audit", "council_trace.jsonl"))
        r["recorded_at"] = datetime.now(timezone.utc).isoformat(timespec="minutes")
        out["runs"][p["id"]] = r
        print(p["id"], r["seconds"], "s", r["verification"], "failed", [f["role"] for f in r["failed"]], "adviser", "error" if "error" in r["adviser"] else "ok", flush=True)
    with open(path, "w", encoding="utf8") as f:
        json.dump(out, f, ensure_ascii=False)
    shutil.copy(path, os.path.join(ROOT, "dashboard", "frontend", "public", "data", "council.json"))


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", default=None)
    a = ap.parse_args()
    main({int(x) for x in a.only.split(",")} if a.only else None)
