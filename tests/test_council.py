"""Policy council: information boundaries, quote verification and audit trace, with a fake language model (no network)."""
import json

import pytest

import agents.council as council
from rag.retriever import KnowledgeBase
from scenarios.flood_relief import build
from traffic.dataset import load_trace
from utils.config import REAL_TRACE, load_config


@pytest.fixture(scope="module")
def setup():
    kb = KnowledgeBase(load_config())
    _, feed = build(load_trace(REAL_TRACE), {}, 42)
    return kb, feed


def fake_llm(prompts):
    """Replies with one real quote from source S1, one invented quote and one bad source id."""
    def chat(system, user, max_tokens=0):
        prompts.append(user)
        if "[S1]" not in user:   # the support check sends claims, not sources
            return {"data": {"results": []}, "model": "fake", "latency_s": 0.0, "usage": {}, "reasoning": ""}
        s1 = user.split("[S1]", 1)[1].split("\n", 1)[1]
        real = " ".join(s1.split()[5:17])
        claims = [{"text": "real", "source": "S1", "quote": real},
                  {"text": "invented", "source": "S1", "quote": "this sentence was never written in any of the source documents at all"},
                  {"text": "missing", "source": "S99", "quote": real}]
        data = {"position": "support_with_conditions", "assessment": "UNVERIFIED-PROSE", "claims": claims, "rationale": "because",
                "recommendation": "r", "human_review": True, "gaps": [{"title": "g", "type": "coordination"}],
                "global_examples": [{"example": "e", "source": "S1", "quote": real}]}
        return {"data": data, "model": "fake", "latency_s": 0.0, "usage": {}, "reasoning": "thinking"}
    return chat


def test_agents_see_only_their_events_and_quotes_are_verified(setup, monkeypatch, tmp_path):
    kb, feed = setup
    prompts = []
    monkeypatch.setattr(council, "chat_json", fake_llm(prompts))
    r = council.convene(kb, feed, "Should the operator exceed the border power cap for the flooded cells?", 52, audit_path=str(tmp_path / "t.jsonl"))
    by = {a["role"]: a for a in r["agents"]}
    # Information boundaries: the cap (slot 50, policy) reaches the regulator only; the flood declaration only the emergency authority
    assert [e["slot"] for e in by["regulator"]["trace"]["events_seen"]] == [0, 50]
    assert [e["slot"] for e in by["emergency"]["trace"]["events_seen"]] == [0, 28, 45]
    assert [e["slot"] for e in by["privacy"]["trace"]["events_seen"]] == [0, 15]
    assert not any("capped at 22 W" in p for p in prompts if "You are the Emergency authority" in p)
    # Only the real quote survives; the invented one and the bad source id are rejected
    for a in r["agents"]:
        assert [c["text"] for c in a["claims"]] == ["real"]
        assert sorted(c["text"] for c in a["rejected"]) == ["invented", "missing"]
    # The adviser sees every released event, and no institution's free text (which could carry rejected claims)
    adviser_prompt = next(p for p in prompts if "Policy and legal adviser" in p)
    assert "slot 50" in adviser_prompt and "slot 28" in adviser_prompt and "UNVERIFIED-PROSE" not in adviser_prompt
    assert "invented" not in adviser_prompt
    assert r["adviser"]["global_examples"][0]["doc"]
    # Audit: one trace line per agent plus the adviser, with retrieval and verification
    lines = [json.loads(x) for x in open(tmp_path / "t.jsonl", encoding="utf8")]
    assert len(lines) == 5 and all(x["run_id"] == r["run_id"] for x in lines)
    assert all(x["retrieval"]["passages"] and "verification" in x for x in lines[:4]) and lines[4]["step"] == "support check"
    # Every verified claim got a support label (the fake model returns none, so they are 'unchecked'), and every gap a search result
    assert all(c["support"] == "unchecked" for a in r["agents"] for c in a["claims"])
    assert r["adviser"]["gaps"][0]["kb_check"]["status"] in ("possibly_covered", "no_match")


def test_adviser_failure_keeps_round_one(setup, monkeypatch):
    kb, feed = setup
    base = fake_llm([])

    def chat(system, user, max_tokens=0):
        if "Policy and legal adviser" in user:
            raise council.LLMError("rate limited")
        return base(system, user)
    monkeypatch.setattr(council, "chat_json", chat)
    r = council.convene(kb, feed, "Who decides on the emergency power exemption?", 52)
    assert len(r["agents"]) == 3 and "error" in r["adviser"]


def test_recorded_runs_are_well_formed():
    r = json.load(open("results/council.json", encoding="utf8"))
    assert {p["id"] for p in r["presets"]} == set(r["runs"])
    for run in r["runs"].values():
        assert run["kind"] == "language-model run" and run["recorded_at"] and run["support_check"].get("counts")
        assert all("kb_check" in g for g in run["adviser"]["gaps"])
        for c in [c for a in run["agents"] for c in a["claims"]] + run["adviser"]["global_examples"]:
            assert c["quote"] and c["chunk_id"]
