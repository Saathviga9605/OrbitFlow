<div align="center">

# OrbitFlow

### AI that decides where a satellite's beams go during a disaster, and agents that check whether it's allowed.

**Deep reinforcement learning** for 10 ms beam decisions · a **safety net** for unfamiliar conditions · **LLM policy agents** that cite their sources · **every decision audited**

[![Tests](https://img.shields.io/badge/tests-182%20passing-2ea44f)](#testing)
[![Deep RL](https://img.shields.io/badge/Deep%20RL-PPO-b48cff)](#the-ai-inside)
[![LLM agents](https://img.shields.io/badge/LLM%20agents-Claude%20Haiku%205.5-ff9f5a)](#policy-council-llm-agents-that-cite-their-sources)
[![RAG](https://img.shields.io/badge/RAG-77%20documents-f2d16b)](#the-ai-inside)
[![ITU-T Y.3172](https://img.shields.io/badge/ITU--T-Y.3172%20mapped-1f6feb)](#itu-alignment)
[![Languages](https://img.shields.io/badge/UI-EN%20%7C%20AR%20%7C%20HI%20%7C%20TA-5fe3c0)](#whats-in-the-app)
[![Python](https://img.shields.io/badge/python-3.11%2B-3776ab)](https://www.python.org/)
[![React](https://img.shields.io/badge/React-18-61dafb)](https://react.dev/)
[![License: MIT](https://img.shields.io/badge/license-MIT-yellow)](LICENSE)

![OrbitFlow: a satellite lighting 12 of 58 ground cells over a flood](docs/assets/hero.png)

</div>

> [!NOTE]
> OrbitFlow is a **research simulation** built on offline datasets. It does not connect to a satellite or a live network. The 22 W border power cap in the flood scenario is **hypothetical**, not a real law.

---

## OrbitFlow in 30 seconds

| 1. A disaster strikes | 2. The AI chooses where the beams go | 3. Checks and humans stay in charge |
|---|---|---|
| A flood cuts the ground networks. Everyone now depends on one satellite, which can point only **12 beams at 58 areas** at once, on a 300 W budget. | Every **10 ms**, a GRU forecasts demand and **BRIDGE**, a deep-RL policy, picks the 12 areas that most need a connection. | **Hard limits** check every choice. A **monitor** hands control to a fixed rule when conditions look unfamiliar. **LLM policy agents** tell people what the rules allow. |

## Highlights

| | | |
|---|---|---|
| **Deep RL in the loop**<br>A permutation-equivariant actor-critic trained with PPO decides beams and power in **2.0 ms**, safety checks included. | **Knows its own limits**<br>An out-of-distribution monitor hands control to a verified rule. On a 6 dB worse channel: **1.72%** late data, against **3.10%** for the AI alone. | **Policy council**<br>4 LLM agents for a regulator, an emergency authority and a data-protection authority, plus an adviser. **70 quotes verified, 1 rejected.** |
| **Explainable**<br>The real network runs **in your browser**. Change one input and watch its choice change. | **Grounded knowledge base**<br>**77 documents, 4,372 pages**, including five emergency-telecom sources and three UAE national documents. Every quotation is checked word for word. | **Auditable by design**<br>Every slot and every agent step is written to an append-only trace, with sources. |
| **0 limit breaches**<br>In 30 flood runs, the agents cut breaches of a test power limit from **23.0** slots (AI alone) to **0**. | **4 languages**<br>English, Arabic (right-to-left), Hindi and Tamil, from one switch. | **182 tests**<br>Including tests that the browser model and the browser physics match Python. |

---

## Contents

[Architecture](#architecture) · [The AI inside](#the-ai-inside) · [Policy council](#policy-council-llm-agents-that-cite-their-sources) · [Key results](#key-results) · [Hackathon criteria](#how-orbitflow-meets-the-judging-criteria) · [ITU alignment](#itu-alignment) · [What's in the app](#whats-in-the-app) · [Quick start](#quick-start) · [API](#api) · [Reproduce](#reproducing-the-results) · [Testing](#testing) · [Layout](#project-layout) · [Limitations](#limitations-and-trade-offs) · [References](#references)

---

## Architecture

```mermaid
flowchart LR
    T[Telemetry<br/>one slot late] --> V[Validate<br/>NaN · stale]
    V --> F[Forecast<br/>GRU + gate]
    V --> M[Safety-net monitor<br/>OOD z-score · EWMA]
    F --> D[Decide<br/>BRIDGE · PPO]
    M -. hands over to rule .-> D
    KB[(Knowledge base<br/>77 docs · BM25)] --> P[Policy agent]
    D --> S[Supervisor<br/>resolve · escalate]
    P --> S
    SA[Safety agent<br/>emergency first] --> S
    S --> G[Guard<br/>hard limits · no AI]
    G --> X[Execute<br/>digital twin]
    G --> A[Audit + review]
    S --> A
    X -. next slot · every 10 ms .-> T
    A -. events and traces .-> C[Policy council<br/>4 LLM agents + RAG]
    KB -. evidence .-> C
    C --> H[Humans decide]

    classDef rl fill:#2a1f3d,stroke:#b48cff,color:#fff
    classDef dl fill:#1b2540,stroke:#7aa7ff,color:#fff
    classDef ood fill:#162a36,stroke:#8fd3ff,color:#fff
    classDef rag fill:#332c14,stroke:#f2d16b,color:#fff
    classDef mas fill:#123029,stroke:#5fe3c0,color:#fff
    classDef llm fill:#3a2415,stroke:#ff9f5a,color:#fff
    classDef none fill:#1f2328,stroke:#8b949e,color:#fff
    class D rl
    class F dl
    class M ood
    class KB rag
    class P,S,SA mas
    class C llm
    class G none
```

**The AI proposes; everything else checks.** Raw model output never reaches the network: the guard, written in plain code, enforces beam count, power budget, power floors, signalling deadlines and caps on every slot. When rules conflict, precedence is fixed: **hard limits > operating constraints > safety > optimisation**. The policy council sits **outside** the 10 ms loop. It advises people and never steers a beam.

![Interactive architecture diagram, with each step tagged by AI technique](docs/assets/architecture.png)

![The agents up close: the real-time lane and the policy-council lane, with one agent's permissions, prohibitions and fallback shown](docs/assets/agents.png)

---

## The AI inside

| Where | AI technique | What exactly | Code |
|---|---|---|---|
| **Decide** | Deep reinforcement learning | **BRIDGE**: permutation-equivariant actor-critic (~38,600 parameters) trained with **PPO**. **Gumbel-Top-K** samples beams with an exact Plackett-Luce probability; a **Dirichlet** head splits power. | `bridge/` |
| **Forecast** | Deep learning (supervised) | **GRU** recurrent network forecasting per-cell demand 3 slots ahead by learning corrections to "repeat the last value", with a causal uncertainty gate. Leak-tested. | `traffic/forecaster.py` |
| **Safety net** | Out-of-distribution detection | Z-scores of line of sight, link gain and total demand against per-slot training statistics, EWMA-smoothed. Threshold = 99th percentile on training episodes (1% false alarms). Statistical, not a neural network. | `bridge/hybrid.py` |
| **Agents** | Multi-agent system | Network, Policy, Safety and Supervisor agents, each seeing only its own events, with typed conflicts, fallbacks and escalation. **Rule-based on purpose**, so 10 ms decisions stay predictable. | `agents/supervisor.py` |
| **Knowledge base** | Retrieval for RAG | BM25 over 12,616 section-aware chunks (TF-IDF, hybrid and dense **bge-small** embeddings evaluated). Verbatim quote verification. | `rag/` |
| **Policy council** | Agentic AI with LLMs | **Claude Haiku 5.5** agents for three institutions plus an adviser, each with RAG, coordinated in two rounds. A second LLM call judges whether each quote supports its claim (**LLM-as-judge**). | `agents/council.py` |
| **AI's mind** | Explainable AI | The real BRIDGE beam-choice network (17,857 parameters) runs in the browser. Single-input **counterfactuals** show what changes its choices. | `dashboard/frontend/src/mind.js` |
| **Guard** | No AI, by design | Hard limits in plain, tested code that no model can bypass. | `bam/validator.py` |

<table>
<tr>
<td width="50%"><img src="docs/assets/mind.png" alt="Inside the AI's mind: the real network ranks cells live in the browser"><br><sub><b>Inside the AI's mind.</b> Pick a cell, change one input, and the real network re-ranks every cell live. The sensitivity bars show the honest answer: queued data drives its choices; the forecast rarely does.</sub></td>
<td width="50%"><img src="docs/assets/safety_net.png" alt="Safety net: the monitor hands control from the AI to the rule"><br><sub><b>The safety net.</b> At slot 71, a surge goes beyond anything in training. The monitor crosses its threshold, beams turn gold and a verified rule takes over.</sub></td>
</tr>
</table>

---

## Policy council: LLM agents that cite their sources

During the flood scenario, events are released **progressively**, and each institution receives **only its own share**:

| Agent | Receives | Mandate |
|---|---|---|
| Telecom regulator | state and policy events (e.g. the 22 W cap at slot 50) | Spectrum, licensing, power limits, cross-border coordination |
| Emergency authority | emergency, fade and state events (e.g. the flood at slot 28) | Disaster response and priority for emergency communications |
| Data-protection authority | demand telemetry and state events | Personal data in telemetry, forecasts and audit logs |
| Policy and legal adviser | **everything**, plus only the **verified** claims of the three | Recommendation, decision owner, conflicts, policy gaps, global examples |

**Every claim must quote its source.** The code then checks it three ways:

1. **Verbatim check:** the quote must appear word for word in the cited passage. Otherwise it's rejected and never reaches the adviser.
2. **Support check (LLM-as-judge):** a second model call labels each quote as *supported*, *partial* or *unsupported* for its claim.
3. **Gap check (no LLM):** each gap the adviser names is searched across all 77 documents. A gap with no close passage is supported, not proven.

| Recorded runs (3 questions) | Result |
|---|---|
| Quotations verified word for word | **70** |
| Rejected (quote not in source) | **1** |
| Support check | 39 supported · 31 partial · **0 unsupported** |
| Time / cost per question | ~50 s · ~1 US cent |
| Global policy examples cited | 17, from Kenya, Rwanda, Jamaica, India, Canada, Italy, the UK, the EU (GDPR), the US FCC, the African Union, Smart Africa, the G20, the UN Recommendation on the Ethics of AI, UNCTAD, WHO and ITU |

![Policy council summary: positions, recommendation, gaps and check counts](docs/assets/council.png)

> **A real gap it surfaces:** even after adding the Tampere Convention, ITU's emergency-telecom guidelines, ITU-R M.1637-1, ITU-T E.106 and the FG-AI4NDM roadmap, **no document in the knowledge base says when a power limit may be waived in an emergency.** OrbitFlow flags this as an open policy gap instead of inventing a rule.

Each step (events seen, retrieval query and passages with scores, model, latency, tokens, stated rationale, verification results) goes to `audit/council_trace.jsonl`, and the page shows the same trace on request.

---

## Key results

Measured on **100 paired test episodes**, averaged over **5 independently trained models**. None of these episodes were used in training, model selection or setting the hand-over threshold.

> [!IMPORTANT]
> **Read this first.** In the 58-cell pass, cells have line of sight in only 36% of cell-slots, and a cell without it cannot be decoded by any beam. About 97% of late time-critical data comes from those moments, so every competent scheduler sits near 12–13% total lateness. The first column counts only late data that a beam *could* have delivered: that is where scheduling choices show.

| Recorded pass | **Late data a beam could have served** | All late time-critical data | Mean delay | Throughput | Beam switches / slot |
|---|---:|---:|---:|---:|---:|
| Fixed rotation | 36.27% | 38.0% | 128.6 ms | 830 Mbps | 11.54 |
| Reactive greedy | 1.35% | 12.7% | 81.8 ms | 1256 Mbps | 7.20 |
| Hand-written rule | 1.07% | 12.5% | 83.1 ms | 1246 Mbps | 7.28 |
| Behaviour clone | 1.19% | 12.5% | 82.4 ms | 1267 Mbps | 7.16 |
| BRIDGE, no forecast | 1.96% | 13.1% | 87.6 ms | 1136 Mbps | 7.45 |
| BRIDGE alone | 1.20% | 12.5% | 83.4 ms | 1233 Mbps | 7.34 |
| **OrbitFlow (BRIDGE + monitor)** | **1.07%** | 12.5% | 83.1 ms | 1246 Mbps | 7.28 |

- **34× less late data than fixed rotation, and lower than the greedy scheduler in all 100 paired episodes** (−0.28 points, 95% CI −0.30 to −0.26; Wilcoxon signed-rank, Holm-corrected p < 0.001).
- **Honest note:** on this recorded pass the monitor hands control to the rule **from the first slot**, because the real demand profile differs from the synthetic training traffic. OrbitFlow's 1.07% here **is the rule's result**; BRIDGE alone gets 1.20%.
- **Across 20 test conditions**, OrbitFlow beats the greedy scheduler in **18** and loses 2 (random bursts 1.87% vs 1.48%; pass shifted −20 slots 3.72% vs 3.68%). It is best or tied-best in 12 of 20 and never the worst learned option. BRIDGE alone wins 14 of 20.

| When the monitor hands over (100 runs per condition) | Share of runs |
|---|---:|
| Synthetic traffic like the training data | 0% |
| Gradual surge / random bursts | 25% / 5% |
| Recorded pass and every stress condition built on it | 100% |

| Other measures | Result |
|---|---|
| Flood scenario, 30 runs | Breaches of a test power limit: 27.1 slots (greedy), 23.0 (BRIDGE alone) → **0** with agents |
| Emergency data served in that flood | 29.2% greedy, 25.6% BRIDGE alone, 22.0% OrbitFlow. The baselines serve more partly by breaking the limit |
| Second demand column (~2× requested rate) | Late data a beam could serve: 10.87% → 7.03% against greedy, at +23 ms mean delay |
| Forecast error at gradual surges | 76% lower than repeating the last value |
| Decision plus safety checks | 2.03 ms mean · 2.67 ms p99 · 7.4 ms max (1,000 decisions, one CPU core) |
| Scenario suite | 10 of 10 scenarios, 35 of 35 pre-written checks |
| Knowledge base | 77 documents · 4,372 pages · 50 of 50 checked citations verbatim |

<table>
<tr>
<td width="50%"><img src="docs/assets/flood.png" alt="Flood replay in 3D at the moment the 22 W cap arrives"><br><sub><b>Flood replay.</b> At slot 50 the cap arrives; OrbitFlow keeps every border beam within 22 W, and the guard's repair is shown for the slot.</sub></td>
<td width="50%"><img src="docs/assets/results.png" alt="Results: 18 of 20 conditions and the stress explorer"><br><sub><b>Results.</b> All seven controllers on the same episodes, the 18-of-20 scoreboard and a stress explorer.</sub></td>
</tr>
</table>

Full statistics, ablations and the blocker register are in [docs/REPORT.md](docs/REPORT.md).

---

## How OrbitFlow meets the judging criteria

| ITU AI for Good criterion | What OrbitFlow shows | Where |
|---|---|---|
| **Knowledge-base quality** | 77 documents (ITU AI Readiness corpus + ITU-R, ITU-T, FCC, emergency-telecom and UAE national sources), section-aware chunks with page numbers and SHA-256 checksums. Retrieval on 33 gold questions: **97% document recall@5, 94% section recall@5, MRR 0.80**. | `rag/`, `results/kb_report.json` |
| **Agent capability in error scenarios** | Ten seeded scenarios with faults (agent crashes, malformed output, stale telemetry), fail-closed behaviour and fallbacks; **35/35** pre-written checks observed. The council answers live questions at any moment of the flood. | `scenarios/suite.yaml`, `agents/` |
| **Policy, standards and gap identification** | Corpus-level gap tests (e.g. no evidence for an emergency exemption from a power limit), adviser-identified gaps typed as responsibility / standard / technology / legislation / coordination / conflicting objectives, each searched in the knowledge base, plus verified global examples. | `results/gaps.json`, `agents/council.py` |
| **Auditability** | Per-slot JSONL audit of what was proposed, what ran, conflicts and sources; per-step council traces; a human review queue. | `audit/`, `audit/council_trace.jsonl` |
| **Alignment with ITU standards** | Y.3172 ML pipeline mapping (model output passes a policy function and guard before the sink; the twin as sandbox) and the AI Readiness factors, both machine-readable with status and gaps. | `knowledge/` |

---

## ITU alignment

- **ITU-T Y.3172 (ML in future networks): partial, by design.** Model output passes the Policy agent and the guard before it reaches the network sink, and the digital twin plays the ML sandbox role. Not implemented: an ML Function Orchestrator, ML intents and standard interfaces between pipeline nodes.
- **ITU AI Readiness Framework:** open data, research, deployment, standards, open source and sandbox factors mapped with evidence in `knowledge/ai_readiness_map.yaml`.
- **Status vocabulary:** every entry is `implemented_in_simulation`, `partial`, `conceptual`, `proposed`, `not_implemented` or `not_applicable`. **No certification or compliance is claimed.**

---

## What's in the app

The web app tells the story in **five chapters**: *The problem · How the AI decides · A flood · Can you trust it? · Try it*. A **"fine print"** switch shows or hides every note, caveat and source.

| Section | What you see |
|---|---|
| **Hero + "What does OrbitFlow do?"** | A 3D satellite story in four acts (observe, forecast, decide, check), the AI for Good, ITU and TDRA badge, a link to the presentation, then three plain-language steps for newcomers |
| **The problem** | The same demand under fixed rotation and OrbitFlow, with a map key and bars on one shared scale |
| **How the AI decides** | Interactive architecture diagram with every step tagged by AI technique; select one for its model, role, permissions, latency and code. Below it, **the agents up close**: the real-time lane (network, policy, safety, supervisor, guard, twin) and the policy-council lane. Hover, tap or focus an agent for what it may do, what it must never do, its failure modes and its fallback |
| **Inside the AI's mind** | The real network running in the browser: rankings, counterfactual what-ifs and a "can you fool it?" monitor test |
| **Seeing demand coming** | Forecast against actual demand |
| **A flood, second by second** | Scrubbable 3D/2D replay of what each agent knew, with an audit record per slot |
| **Policy council** | Summary card by default; the full deliberation, evidence and trace on request; live questions when the API is running |
| **Safety net** | The monitor's score, the threshold and the hand-over moment, with beams turning gold |
| **Does it work?** | The 18/20 scoreboard, a stress explorer over 20 conditions, multi-run results and ablations |
| **The rulebook** | Ask the documents in your own words and get exact quotations, or an honest "not supported". The source library shows one dot per document, grouped into strategies, standards, regulation and UAE national documents; hover or tap a dot for its title, issuer, year and pages |
| **Try it · Play · Console** | A what-if grid, a live simulation with your own power cap, fade and traffic seed (each case sent to a human is listed with its slot, cells and reason), a game where you play the satellite against the AI, and a chart-first operations console |
| **Footer** | Hackathon credit, presentation link and team contacts |

**Exhibition stage (Windows):** after building, double-click `Start_OrbitFlow_Stage.bat`. It replays recorded data offline in full screen, restarts its local server if it crashes or stops answering, and logs to `logs/stage.log`.

---

## Quick start

Trained models and results are included, so you don't need to train anything.

**Prerequisites:** Python 3.11+ and Node.js 18+, or Docker.

```bash
pip install -r requirements.txt

cd dashboard/frontend
npm install
npx vite build
cd ../..

python -m uvicorn dashboard.api:app --port 8000
```

Open <http://localhost:8000>.

<details>
<summary><b>Docker</b></summary>

```bash
docker compose up --build
```

Open <http://localhost:8000>. The first build downloads PyTorch and takes several minutes.
</details>

<details>
<summary><b>Static only (no server)</b></summary>

The story, game, AI's mind and recorded council runs need no server:

```bash
cd dashboard/frontend
npx vite build
npx vite preview --port 4173
```

Live simulations, live council questions and "Ask the documents" need the API; they switch off and show the start command when it isn't running.
</details>

<details>
<summary><b>One offline HTML file (no server, no internet)</b></summary>

```bash
cd dashboard/frontend
npm run build:offline      # -> dist_offline/OrbitFlow_offline.html (about 7 MB)
```

Everything the static site shows (code, fonts, logos and all recorded results) is packed into one file that opens by double-clicking, even with no internet. As on a static host, features that need the Python API stay off.
</details>

<details>
<summary><b>Language-model keys for live council questions</b></summary>

Create `OrbitFlow/.env` (git- and Docker-ignored). Any OpenAI-compatible gateway works:

```bash
OPENAI_API_KEY=...
OPENAI_BASE_URL=https://your-gateway/v1     # optional; default model on a gateway: claude-haiku-5-5
OPENROUTER_API_KEY=...                       # optional fallback to free OpenRouter models
```

Override the model order with `ORBITFLOW_LLM_MODELS`, e.g. `openai:claude-haiku-5-5,openrouter:google/gemma-4-31b-it:free`. Each live question makes 5 model calls.
</details>

---

## API

Interactive docs are at <http://localhost:8000/docs> while the server runs.

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/health` | Service and model status |
| `POST` | `/api/simulate?cap_w=22&fade_db=6&seed=42&agents=true` | Run the flood scenario through the full pipeline |
| `POST` | `/api/council?q=...&slot=52` | Policy council at a moment of the flood (needs a model key; about a minute) |
| `POST` | `/api/ask?q=...` | Grounded answer from the knowledge base, as quotations only. No LLM: a sentence is quoted only if it covers most of the question's concepts. Filler words are ignored and a short list of regulatory synonyms counts (for example, *rules* matches *recommendation* or *shall*, *limit* matches *maximum permissible*) |
| `GET` | `/api/results/{name}` | Any result file, such as `multirun` or `kb_report` |
| `POST` | `/api/scenarios/{id}/run` | Run a suite scenario (S1–S10) |
| `POST` | `/api/policy/run?profile=ae-demo&cap_w=16` | Flood under a (customised) policy profile |
| `POST` | `/api/interpret?text=...` | Request in any of 4 languages → intent → run → localised explanation |
| `GET` | `/api/agents`, `/api/governance`, `/api/policy/profiles` | Registry, standards and readiness bundle, profiles |

```bash
curl -X POST "http://localhost:8000/api/council?q=Who%20may%20waive%20the%20border%20power%20cap%3F&slot=52"
```

Limits: `cap_w` between 2 and 300, `fade_db` between 0 and 20, `slot` between 0 and 99, and `q` at most 500 characters. Out-of-range values return `422`.

---

## Reproducing the results

All runs use CPU and fixed seeds. Times are approximate, from a 16-core desktop.

```bash
pip install -r requirements.txt

# 1. Fetch and index the documents (not redistributed in this repository)
python scripts/fetch_kb.py
python -m rag.ingest
python -m rag.eval_retrieval --build-dense
python scripts/build_kb_report.py

# 2. Train the forecaster (about 6 min)
python -m traffic.train_forecaster

# 3. Train BRIDGE and its no-forecast control, 5 seeds each (about 10-15 min per run)
for s in 1 2 3 4 5; do
  python -m bridge.train_ppo --tag rg_s$s --seed $s
  python -m bridge.train_ppo --tag rgnf_s$s --seed $s --no-forecast
done

# 4. Evaluate
python scripts/run_experiments.py --tag rg --gate    # multi-run matrix
python scripts/run_studies.py --tag rg               # emergency, factorial, flux density, latency, stress, sensitivity
python scripts/run_eval.py                           # replay and what-if grid; copies data to the UI
python scripts/build_handover_replay.py              # safety-net replay
python scripts/build_mind.py                         # browser model for "Inside the AI's mind"
python scripts/build_council.py                      # policy-council runs (needs a model key; ~3 min, ~3 US cents)
python scripts/run_suite.py                          # ten scenarios + governance bundle (about 35 s)

# 5. Rebuild the UI
cd dashboard/frontend && npx vite build
```

`scripts/run_eval.py` loads `models/bridge_ppo.pt`, a copy of the seed-3 checkpoint `models/exp/bridge_ppo_rg_s3.pt`. For a quick smoke run, add `--fast` to the training commands and `scripts/run_eval.py`.

---

## Testing

```bash
python -m pytest -q tests      # 182 tests, about 2 minutes
```

| Area | What the tests check |
|---|---|
| Digital twin and channel | Queue conservation, SINR behaviour, capacity boundaries |
| Link budget | FSPL and noise reference values, agreement with an independent budget |
| Guard | Hard limits, dynamic-constraint conflicts, bounded power and proactive signalling under random proposals |
| Forecasting | No leakage from future demand, serialisation, gate causality |
| BRIDGE and hybrid | Sampler matches its probability, action validity, inference time, monitor behaviour |
| Agents | Information boundaries, full audit coverage, emergency priority, fault handling |
| Knowledge base | Provenance, checksums, verbatim citations, unsupported and off-topic questions |
| Policy council | Information boundaries, rejection of invented quotes, adviser isolation from rejected claims, audit trace (fake model, no network) |
| Inside the AI's mind | Browser scores, picks, what-ifs and monitor match the Python model |
| Game | JavaScript physics reproduces recorded Python runs |
| API | Health, error handling, repeatable simulations, grounded answers |

---

## Project layout

```
agents/         Network, Policy, Safety, Supervisor; policy council (council.py) and LLM client (llm.py); registry
audit/          Per-slot JSONL records and council traces
bam/            Guard: hard limits and repair
bridge/         BRIDGE policy, PPO and behaviour cloning, hybrid monitor, baselines
dashboard/      FastAPI server and React story UI (3D views, AI's mind, policy council, console)
data/raw/       Offline NTN datasets
digital_twin/   Queues, SINR, KPIs, explicit link budget
docs/           Report, operations guide, demo script, parameter sheet, provenance
i18n/           Lexicon interpreter, localised explanations, locales (en, ar, hi, ta)
knowledge/      Standards map, AI-readiness map, knowledge catalogue
models/         Trained checkpoints and the monitor's reference statistics
policy/         Policy engine and country/operator profiles (illustrative)
rag/            Ingestion, retrieval, citation checks, manifest, index
results/        Every number the UI shows
scenarios/      Event engine with information boundaries, flood scenario, scenario suite
scripts/        Experiments, studies, evaluation, replays, document fetch, stage server
tests/          Test suite
traffic/        Forecaster, synthetic demand, dataset splits
utils/          Config and statistics helpers
```

<details>
<summary><b>Configuration</b> (<code>config.yaml</code>)</summary>

| Section | Controls |
|---|---|
| `scenario` | Cells, beams, power budget, telemetry lag |
| `link` | Radio parameters |
| `queues`, `timing_guard` | Buffers, delay budgets, signalling limits |
| `reward`, `bridge`, `predictor` | Training |
| `demo`, `emergency`, `agents` | Flood scenario and agent behaviour |
| `rag` | Retrieval and evidence thresholds |

If you change `link`, rerun the experiments and studies.
</details>

---

## Limitations and trade-offs

We report what doesn't work as clearly as what does.

- **On the recorded pass, the rule is in control.** BRIDGE is used where it was trained; retraining it on pass-like demand is the next step. A first retraining attempt made it worse under stress (14 → 8 wins), so it was not deployed.
- **12 beams for 58 cells is easier per beam** than the earlier 4-for-19 setup, so simple rules come close.
- **Delay:** time-critical data goes first, so mean delay is 1.3–23 ms higher than the greedy scheduler's.
- **Forecasting** helps at gradual ramps but is worse than repeating the last value on random bursts and on the recorded pass. In single-cell sensitivity tests, **queued data drives BRIDGE's choices** (a picked cell lost its pick in 573 of 611 tests when its queue was emptied) and the forecast rarely does (7 of 624).
- **The agents trade emergency throughput for zero breaches** (22.0% emergency data served vs 25.6% for BRIDGE alone, which breaks the limit).
- **Policy council:** answers vary between runs. Quotes are verified word for word, but the support check is itself a model call and can be wrong. Recommendations and gaps need human review.
- **Simulation only:** offline datasets, a digital twin and a hypothetical cap. No real satellite, network or law is involved.

---

## Documentation

| Document | Contents |
|---|---|
| [docs/REPORT.md](docs/REPORT.md) | Full results, statistics, blocker register and readiness checklist |
| [docs/OPERATIONS.md](docs/OPERATIONS.md) | Coordination, failure handling, registry, policy profiles, multilingual, scenarios, standards |
| [docs/demo_script.md](docs/demo_script.md) | Demo walkthrough and likely questions |
| [docs/link_budget_parameters.md](docs/link_budget_parameters.md) | Every radio parameter, its source and status |
| [docs/data_provenance.md](docs/data_provenance.md) | Datasets, model inputs and splits |
| [`rag/knowledge_base/manifest.yaml`](rag/knowledge_base/manifest.yaml) | Every document, with checksum and source |

## References

- Schulman et al., *Proximal Policy Optimization Algorithms*, 2017.
- Kool et al., *Stochastic Beams and Where to Find Them*, ICML 2019.
- Cho et al., *Learning Phrase Representations using RNN Encoder-Decoder*, 2014.
- ITU-T Y.3172, *Architectural framework for machine learning in future networks including IMT-2020*, 2019.
- ITU, *AI Ready: Analysis Towards a Standardized Readiness Framework*, Report 2.0, 2026.
- *Tampere Convention on the Provision of Telecommunication Resources for Disaster Mitigation and Relief Operations*, 1998.
- ITU-D, *Guidelines for national emergency telecommunication plans*, 2020.
- ITU-R M.1637-1 (2019); ITU-T E.106 (2003); ITU-R SF.358-5 (1995).
- ITU/WMO/UNEP FG-AI4NDM, *Standardization Roadmap on Natural Disaster Management*, 2022.

## Acknowledgements

Built for the ITU AI for Good hackathon, jointly hosted by ITU and the UAE's Telecommunications and Digital Government Regulatory Authority (TDRA). With thanks to TDRA for its support.

**Team OrbitFlow:** [Saathviga](https://www.linkedin.com/in/saathvigab/), [Balaji](https://www.linkedin.com/in/balaji-s-898379219/) and [Dr. Kaythry](https://www.linkedin.com/in/dr-kaythry-pandurangan-03a7a644/) · [Presentation](https://docs.google.com/presentation/d/12WHW4is-kTX3nQN9knXeB8QfXhs2jDtj/edit?usp=sharing&rtpof=true&sd=true)

The knowledge base draws on the [ITUAIReadiness](https://github.com/CrashingGuru/ITUAIReadiness) document repository (MIT licence), along with ITU-R, ITU-T, ITU-D, FCC, IFRC and UN publications.

## License

Code is released under the [MIT License](LICENSE). Knowledge-base documents keep their publishers' terms; they are fetched by `scripts/fetch_kb.py` and aren't redistributed here.
