# OrbitFlow

**Learned, safety-checked beam hopping for a LEO satellite, with every decision audited.**

[![Tests](https://img.shields.io/badge/tests-182%20passing-2ea44f)](#testing)
[![Python](https://img.shields.io/badge/python-3.11%2B-3776ab)](https://www.python.org/)
[![PyTorch](https://img.shields.io/badge/PyTorch-CPU-ee4c2c)](https://pytorch.org/)
[![React](https://img.shields.io/badge/React-18-61dafb)](https://react.dev/)
[![License: MIT](https://img.shields.io/badge/license-MIT-yellow)](LICENSE)

A satellite can light only 12 of its 58 ground cells in each 10 ms slot, on a 300 W budget, over three regional clusters covering about 163 km². During a disaster, the people who most need a link compete with everyone else under the footprint.

OrbitFlow forecasts demand, chooses beams with a reinforcement-learned policy, and checks each decision against hard limits and operating constraints before it runs. Every slot is written to an audit log, and rule evidence is quoted word for word from real ITU and FCC documents.

> OrbitFlow is a research simulation built on offline datasets. It does not connect to a satellite or run in a live network.

> **Version 3** targets the revised 58-cell dataset (12 beams, 300 W). The 19-cell, 4-beam setup and its results are archived in `data/legacy_19cell/`, `models/legacy_19cell/` and `results/legacy_19cell/`; see [docs/REPORT.md](docs/REPORT.md) for both.

![OrbitFlow story interface](docs/assets/hero.png)

## Contents

- [Key results](#key-results)
- [Quick start](#quick-start)
- [What's in the app](#whats-in-the-app)
- [How it works](#how-it-works)
- [API](#api)
- [Reproducing the results](#reproducing-the-results)
- [Testing](#testing)
- [Project layout](#project-layout)
- [Configuration](#configuration)
- [Documentation](#documentation)
- [References](#references)

## Key results

Measured on 100 paired test episodes, averaged over 5 independently trained models. None of these episodes were used in training, model selection or setting the hybrid's switch threshold.

**Read this first.** In the 58-cell pass, cells have line of sight in only 36% of cell-slots, and a cell without it cannot be decoded by any beam. About 97% of late time-critical data comes from those moments, so every competent scheduler sits near 12–13% total lateness. The first column counts only late data that a beam *could* have delivered; that is where scheduling choices show.

**OrbitFlow's controller is a hybrid.** BRIDGE, the learned policy, schedules by default. An out-of-distribution monitor compares live telemetry (line of sight, link strength, total demand) with BRIDGE's training traffic and hands control to the hand-written predictive rule when it drifts too far. The threshold is the 99th percentile of the monitor score on training-split episodes (1% false alarms); no test condition was used to set it.

| Recorded pass | Late data a beam could have served | All late time-critical data | Mean delay | Throughput | Beam switches per slot |
|---|---:|---:|---:|---:|---:|
| Fixed rotation | 36.27% | 38.0% | 128.6 ms | 830 Mbps | 11.54 |
| Reactive greedy | 1.35% | 12.7% | 81.8 ms | 1256 Mbps | 7.20 |
| Hand-written rule | 1.07% | 12.5% | 83.1 ms | 1246 Mbps | 7.28 |
| Behaviour clone | 1.19% | 12.5% | 82.4 ms | 1267 Mbps | 7.16 |
| BRIDGE, no forecast | 1.96% | 13.1% | 87.6 ms | 1136 Mbps | 7.45 |
| BRIDGE alone | 1.20% | 12.5% | 83.4 ms | 1233 Mbps | 7.34 |
| **OrbitFlow (BRIDGE + monitor)** | **1.07%** | 12.5% | 83.1 ms | 1246 Mbps | 7.28 |

OrbitFlow beat Reactive on serviceable late data in all 100 paired episodes (−0.28 points, 95% CI −0.30 to −0.26; Wilcoxon signed-rank, Holm-corrected p < 0.001). **On this pass the monitor hands control to the rule from the first slot**, because the recorded demand profile differs from the synthetic training traffic, so OrbitFlow's result here *is* the rule's result.

Across all 20 test conditions, OrbitFlow is lower than Reactive on serviceable late data in **18** and worse in 2 (random bursts 1.87% vs 1.48%; pass shifted −20 slots 3.72% vs 3.68%). It is the best or tied-best controller in 12 of 20, and never the worst learned option: on a 6 dB worse channel it is at 1.72% where BRIDGE alone is at 3.10%. BRIDGE alone beats Reactive in 14 of 20. Mean delay is higher than Reactive's in every condition, by 1.3–23 ms.

| When the monitor hands over (100 runs per condition) | Share of runs |
|---|---:|
| Synthetic traffic like the training data (calm, hotspots, mixed) | 0% |
| Gradual surge / random bursts | 25% / 5% |
| Recorded pass and every stress condition built on it | 100% |

| Other measures | Result |
|---|---|
| Second demand column (`pass:arrivals`, ~2× the requested rate) | Serviceable late data 10.87% → 7.03% against Reactive, at +23 ms mean delay |
| Flood scenario, 30 runs | Breaches of a test power limit: 27.1 slots (Reactive), 23.0 (BRIDGE alone) → **0** with agents |
| Emergency data served in that flood | 29.2% Reactive, 25.6% BRIDGE alone, 22.0% OrbitFlow. The baselines serve more partly by breaking the limit; emergency cells are often out of line of sight |
| Forecast error at gradual demand surges | 76% lower than repeating the last value |
| Decision plus safety checks | 2.03 ms mean, 2.67 ms p99, 7.4 ms max over 1,000 decisions on one CPU core |
| Scenario suite | 10 of 10 scenarios, 35 of 35 checks |
| Knowledge base | 74 documents, 4,307 pages, 49 of 49 checked citations verbatim, including five emergency-telecommunications sources added for the policy council |

### Trade-offs

- **On real data the rule is in control.** The learned policy is used where it was trained; training it on pass-like demand, so the monitor keeps it in control on the real pass, is the next step.
- **The scheduling problem got easier per beam.** With 12 beams for 58 cells, covering the six hotspots and whichever cells have line of sight already captures most of the value, so simple rules come close.
- **Delay:** time-critical data goes first, so mean delay is 1.3–23 ms higher than Reactive's.
- **Forecasting:** the GRU helps at gradual ramps but is worse than repeating the last value on random bursts and on the recorded pass. BRIDGE without the forecast is still clearly worse on the recorded pass (1.96% vs 1.20%).
- **A retraining attempt failed.** Rewarding serviceable lateness with pass-shift and line-of-sight augmentation improved synthetic traffic but made BRIDGE worse on the recorded pass and under stress (14 → 8 wins against Reactive), so it was not deployed. See [docs/REPORT.md](docs/REPORT.md).
- **What drives BRIDGE's choices:** queued data, mostly. In the calm safety-net episode (seed 50000, slots 48–99), emptying a picked cell's queues removed it from the picks in 573 of 611 tests. Replacing that cell's forecast with its last observed demand did so in 7 of 624. These are single-cell sensitivity tests on one episode; they don't measure the forecast's effect on results.
- **Policy council:** answers vary between runs and take about a minute. Quotations are verified word for word; whether a quote supports its claim is judged by a second model call, which can itself be wrong. The recommendation and gaps are the model's analysis and need human review, and a gap with no matching passage is supported, not proven. The knowledge base has little on emergency priority, so answers on that topic rest on weak evidence.
- **Agent cost:** the agents give up some emergency throughput in exchange for zero limit breaches.

The full statistics are in [docs/REPORT.md](docs/REPORT.md).

## Quick start

Trained models and results are included, so you don't need to train anything to run the app.

**Prerequisites:** Python 3.11+ and Node.js 18+, or Docker.

### Local

```bash
pip install -r requirements.txt

cd dashboard/frontend
npm install
npx vite build
cd ../..

python -m uvicorn dashboard.api:app --port 8000
```

Open <http://localhost:8000>.

### Docker

```bash
docker compose up --build
```

Open <http://localhost:8000>. The first build downloads PyTorch and takes several minutes.

### Static only

The story, game and precomputed results need no server:

```bash
cd dashboard/frontend
npx vite build
npx vite preview --port 4173
```

**Exhibition stage (Windows):** after building, double-click `Start_OrbitFlow_Stage.bat`. It replays recorded simulation data offline in full screen, restarts its local server if it crashes or stops answering, and logs to `logs/stage.log`.

The 3D network in the hero, flood replay and safety net draws recorded slots. Its location and scale are illustrative. Only one 3D scene draws at a time, phones get a lighter version, and the 2D map is shown if 3D is unavailable.

The "Ask anything" and "Run it live" features need the API. They switch off, and show the command to start it, when it isn't running.

## What's in the app

| Chapter | What you see |
|---|---|
| **Policy council** | A summary card by default: each institution's position, the adviser's recommendation, the policy gaps and the check counts. The full deliberation opens on request. Three recorded runs at moments in the flood scenario, plus live questions when the API and an OpenRouter key are available. Shows what each agent was told, its position, verified quotations, rejected claims, the adviser's recommendation, gaps, global examples and the full audit trace |
| **OrbitFlow in 30 seconds** | Three plain-language steps under the hero, for visitors with no background. The menu groups the page into five chapters, and a "fine print" switch shows or hides the notes, caveats and sources under each chart (hidden by default, remembered per browser) |
| Hero | Full-screen 3D satellite story in four acts: observe, forecast, decide, check (beams and demand from the recorded flood replay) |
| How it works | Interactive flowchart of the decision loop; select any step for its role, permissions, latency and code |
| Three ways to choose | The same demand under three schedulers; 100-dot comparison of late data, fixed rotation (36.27%) against OrbitFlow (1.07%, 34× fewer), with the greedy-scheduler figure (1.35%) stated alongside |
| Seeing demand coming | Forecast against actual demand |
| How it decides | The decision chain, with measured timing |
| A flood, second by second | Scrubbable replay of what each agent knew, with an audit record per slot |
| **Your turn** | Play the satellite against the AI, on the same physics |
| **Inside the AI's mind** | BRIDGE's real beam-choice network (17,857 parameters) runs in the browser. Pick a cell, change one input and see its new rank; change demand or signal and rerun the hand-over monitor. Sensitivity totals are shown next to the single examples |
| **Safety net** | Live replay of the out-of-distribution monitor: its score per slot, the threshold, and the moment control hands over from the AI to the verified rule. Shown in 3D: beams turn from teal to gold at the hand-over, with a 2D map one click away |
| Does it work? | 18/20 scoreboard against the simple scheduler, a stress explorer (pick any of 20 conditions and compare every controller), multi-run results and ablations |
| Try it yourself | What-if grid over 30 precomputed runs, plus new live simulations |
| The rulebook | Ask the documents in your own words and get exact quotations |
| **Operations console** | Chart-first view of ten executed scenarios (pass rings, check pills, decision timeline, KPI bars against baselines), an interactive agent pipeline graph, policy profile tiles, a standards status bar with AI-readiness meters, and validation rings and bar charts. Full reasoning and tables sit in expandable sections. In English, Arabic (RTL), Hindi and Tamil |
| How we know | Where each kind of number comes from |

| | |
|---|---|
| ![Flood replay](docs/assets/flood.png) | ![Beat the AI game](docs/assets/game.png) |

## How it works

```mermaid
flowchart LR
    A[Observe<br/>lagged telemetry] --> B[Predict<br/>residual GRU + gate]
    B --> C[Decide<br/>BRIDGE PPO + OOD monitor<br/>rule fallback]
    C --> D[Deliberate<br/>4 rule-based agents]
    E[(Evidence<br/>74 documents)] -.precomputed.-> D
    D --> F[Guard<br/>hard limits]
    F --> G[Execute<br/>digital twin]
    G --> H[Audit<br/>JSONL per slot]
    G --> A
```

| Component | Approach |
|---|---|
| **Forecaster** | GRU that learns corrections to repeating the last value. It predicts 3 slots ahead, and falls back when its recent error is high. A leak test proves future demand can't affect it. |
| **BRIDGE** | Permutation-equivariant actor-critic trained with PPO. Gumbel-Top-K samples beams with an exact Plackett-Luce probability, and a Dirichlet splits power. About 38,600 parameters. |
| **OOD monitor** | Z-scores line-of-sight fraction, mean LOS link gain and total demand against per-slot training statistics; an EWMA above the training-set 99th percentile latches control to the hand-written rule (`bridge/hybrid.py`, fitted by `scripts/fit_hybrid.py`). |
| **Agents** | Network, Policy, Safety and Supervisor, each seeing only its own events. These are deterministic rules, chosen so time-critical decisions stay predictable. No language model takes part in beam control. |
| **Policy council** | Language-model agents that advise humans, outside the control loop (`agents/council.py`). A telecom regulator, an emergency authority and a data-protection authority each receive only the scenario events addressed to them, search the knowledge base and give separate assessments. A policy and legal adviser then combines their verified claims into a recommendation, decision owner, conflicts, policy gaps and global examples. Each quotation is checked word for word against its cited passage, and rejected claims never reach the adviser. A second model call checks whether each verified quote actually supports its claim (supported, partial or unsupported), and each gap the adviser names is searched in the knowledge base without a model. Every step is written to `audit/council_trace.jsonl`. The model is Claude Haiku 5.5 through an OpenAI-compatible gateway (`OPENAI_BASE_URL`, `OPENAI_API_KEY`), with free OpenRouter models as backup (`agents/llm.py`) |
| **Guard** | Enforces beam count, power budget, power floors, signalling deadlines and per-cell caps. It schedules signalling service early, protects selected emergency beams during proactive scheduling, and rejects infeasible hard constraints instead of returning an invalid action. It runs in every configuration; raw model output never reaches the twin. |
| **Knowledge base** | Section-aware chunks with page numbers and checksums. BM25 was the best retriever tested. A quote that isn't verbatim in its source is dropped, and off-topic questions are refused. |
| **Digital twin** | Slot-level queues with real-time priority, SINR with inter-beam interference, and KPI aggregation. |

Priority when rules conflict: hard limits, then operating constraints, then safety, then optimisation.

### AI techniques at a glance

| Where | AI technique | What exactly |
|---|---|---|
| Forecast | Deep learning (supervised) | GRU recurrent network predicting per-cell demand 3 slots ahead, with an uncertainty gate (`traffic/forecaster.py`) |
| Decide | Deep reinforcement learning | BRIDGE: permutation-equivariant actor-critic, PPO, Gumbel-Top-K beam sampling, Dirichlet power split (`bridge/`) |
| Safety net | Out-of-distribution detection | Z-scores of live telemetry against training statistics, EWMA-smoothed, threshold from training data; statistical, not a neural network (`bridge/hybrid.py`) |
| Agents | Multi-agent system | Network, Policy, Safety and Supervisor agents with separate information and typed conflict resolution; rule-based, no LLM, so real-time decisions stay predictable (`agents/supervisor.py`) |
| Knowledge base | Retrieval for RAG | BM25 over 74 documents (dense embeddings evaluated), verbatim quote verification (`rag/`) |
| Policy council | Agentic AI with LLMs | Claude Haiku 5.5 agents for three institutions plus an adviser, each with RAG, coordinated in two rounds; a second LLM call checks citations (LLM-as-judge); outside the real-time loop (`agents/council.py`) |
| AI's mind | Explainable AI | The real BRIDGE network runs in the browser; single-input counterfactuals show what changes its choices (`dashboard/frontend/src/mind.js`) |
| Guard | No AI, by design | Hard limits in plain, tested code that no model can bypass (`bam/validator.py`) |

### Operations layer

On top of that core, OrbitFlow adds the following. Details are in [docs/OPERATIONS.md](docs/OPERATIONS.md).

- **Coordination and resilience:** the Supervisor contains Network-agent crashes, malformed output and timeouts with a deterministic fallback. It fails closed when the Policy agent is down and protects every emergency cell when the Safety agent is. It validates telemetry (NaN, negative or stale values, with conservative mode), types every conflict, and escalates to a human.
- **Agent registry** (`agents/registry.yaml`): roles, permissions, failure modes and fallbacks. The Network agent is replaceable and the Policy and Safety agents can be disabled.
- **Policy profiles** (`policy/profiles/`): baseline, UAE-oriented and India-oriented, all marked **illustrative**. They are validated, versioned and checked for conflicts. Changing the profile changes the permitted action without touching the model.
- **Multilingual:** the entire app is available in English, Arabic (right-to-left), Hindi and Tamil from one switch in the top bar. Requests in any of the four are parsed by a lexicon (not an LLM) into one language-independent intent, and explanations come from localised templates filled only with measured numbers. System-produced text such as agent rationales and document quotations stays in English by design.
- **Scenario suite** (`scenarios/suite.yaml`): ten seeded scenarios with expectations written before the runs; 35/35 checks observed.
- **Standards and readiness maps** (`knowledge/`): machine-readable, with evidence and gaps. No compliance is claimed.

## API

Interactive docs are at <http://localhost:8000/docs> while the server runs.

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/health` | Service and model status |
| `POST` | `/api/simulate?cap_w=22&fade_db=6&seed=42&agents=true` | Run the flood scenario through the full pipeline |
| `POST` | `/api/council?q=...&slot=52` | Policy council on the flood scenario (needs a model key in `.env`; about a minute) |
| `POST` | `/api/ask?q=...` | Grounded answer from the knowledge base, as quotations only |
| `GET` | `/api/results/{name}` | Any result file, such as `multirun` or `kb_report` |
| `POST` | `/api/scenarios/{id}/run` | Run a suite scenario (S1–S10) |
| `POST` | `/api/policy/run?profile=ae-demo&cap_w=16` | Flood under a (customised) policy profile |
| `POST` | `/api/interpret?text=...` | Multilingual request → intent → run → localised explanation |
| `GET` | `/api/agents`, `/api/governance`, `/api/policy/profiles` | Registry, standards/readiness/knowledge bundle, profiles |

```bash
curl -X POST "http://localhost:8000/api/ask?q=What%20is%20an%20ML%20sandbox%3F"
```

Limits: `cap_w` must be between 2 and 100, `fade_db` between 0 and 20, and `q` at most 500 characters. Out-of-range values return `422`.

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

# 3. Train BRIDGE and its control, 5 seeds each (about 10-15 min per run; parallelise if you can)
for s in 1 2 3 4 5; do
  python -m bridge.train_ppo --tag rg_s$s --seed $s
  python -m bridge.train_ppo --tag rgnf_s$s --seed $s --no-forecast
done

# 4. Evaluate
python scripts/run_experiments.py --tag rg --gate    # multi-run matrix
python scripts/run_studies.py --tag rg               # emergency, factorial, flux density, latency, stress, sensitivity
python scripts/run_eval.py                           # replay and what-if grid; copies data to the UI
python scripts/build_handover_replay.py              # safety-net replay
python scripts/build_mind.py                         # browser model for "Inside the AI's mind" (run after the replay)
python scripts/build_council.py                      # policy-council runs (needs a model key; about 3 minutes, roughly 3 US cents)
python scripts/run_suite.py                          # ten demonstration scenarios + governance bundle (about 35 s)

# 5. Rebuild the UI
cd dashboard/frontend && npx vite build
```

`scripts/run_eval.py` loads `models/bridge_ppo.pt`, which is a copy of the seed-3 checkpoint `models/exp/bridge_ppo_rg_s3.pt`. Copy your own checkpoint there after retraining.

For a quick smoke run, add `--fast` to the training commands and `scripts/run_eval.py`.

## Testing

```bash
python -m pytest -q tests
```

| Area | What the tests check |
|---|---|
| Digital twin and channel | Queue conservation, SINR behaviour, capacity boundaries |
| Link budget | FSPL and noise reference values, agreement with an independent budget |
| Guard | Hard limits, dynamic-constraint conflicts, bounded power allocation and proactive signalling under random proposals |
| Forecasting | No leakage from future demand, serialisation, gate causality |
| BRIDGE | Sampler matches its probability, action validity, inference time |
| Agents | Information boundaries, full audit coverage, emergency priority |
| Knowledge base | Provenance, verbatim citations, unsupported and off-topic questions |
| API | Health, error handling, repeatable simulations, grounded answers |
| Game | JavaScript physics reproduces recorded Python runs |
| Policy council | Information boundaries, quote verification and audit trace, using a fake model (no network) |
| Inside the AI's mind | Browser scores, picks, what-ifs and monitor match the Python model |

## Project layout

```
agents/         Network, Policy, Safety, Supervisor; policy_rules.yaml; registry.yaml
audit/          Per-slot JSONL records
bam/            Guard: hard limits and repair
bridge/         BRIDGE policy, PPO and behaviour cloning, baselines
dashboard/      FastAPI server and React story UI (incl. Operations console)
i18n/           Lexicon interpreter, localised explanations, locales (en, ar, hi, ta)
knowledge/      Standards map, AI-readiness map, knowledge catalogue
policy/         Policy engine and country/operator profiles
data/raw/       Offline NTN datasets
digital_twin/   Queues, SINR, KPIs, explicit link budget
docs/           Report, demo script, parameter sheet, provenance
models/         Trained checkpoints
rag/            Ingestion, retrieval, citation checks, manifest, index
results/        Every number the UI shows
scenarios/      Event engine with information boundaries, flood scenario
scripts/        Experiments, studies, evaluation, document fetch
tests/          Test suite
traffic/        Forecaster, synthetic demand, dataset splits
utils/          Config and statistics helpers
```

## Configuration

All tunables are in [`config.yaml`](config.yaml):

| Section | Controls |
|---|---|
| `scenario` | Cells, beams, power budget, telemetry lag |
| `link` | Radio parameters |
| `queues`, `timing_guard` | Buffers, delay budgets, signalling limits |
| `reward`, `bridge`, `predictor` | Training |
| `demo`, `emergency`, `agents` | Flood scenario and agent behaviour |
| `rag` | Retrieval and evidence thresholds |

If you change `link`, rerun the experiments and studies.


## Documentation

| Document | Contents |
|---|---|
| [docs/REPORT.md](docs/REPORT.md) | Full results, statistics, blocker register and readiness checklist |
| [docs/OPERATIONS.md](docs/OPERATIONS.md) | Coordination, failure handling, registry, policy profiles, multilingual, scenarios, standards and readiness, extending |
| [docs/demo_script.md](docs/demo_script.md) | Three-minute demo and likely questions |
| [docs/link_budget_parameters.md](docs/link_budget_parameters.md) | Every radio parameter, its source and status |
| [docs/data_provenance.md](docs/data_provenance.md) | Datasets, model inputs and splits |
| [`rag/knowledge_base/manifest.yaml`](rag/knowledge_base/manifest.yaml) | Every document, with checksum and source |

## References

- Schulman et al., "Proximal Policy Optimization Algorithms", 2017.
- Kool et al., "Stochastic Beams and Where to Find Them", ICML 2019.
- Cho et al., "Learning Phrase Representations using RNN Encoder-Decoder", 2014.
- ITU-T Y.3172, machine learning in future networks.
- ITU-R SF.358-5, power flux-density limits.
- ITU, *AI Ready: Analysis Towards a Standardized Readiness Framework*, Report 2.0, 2026.

## Acknowledgements

The knowledge base draws on the [ITUAIReadiness](https://github.com/CrashingGuru/ITUAIReadiness) document repository (MIT licence), along with ITU-R and FCC publications.

## License

Code is released under the [MIT License](LICENSE). Knowledge-base documents keep their publishers' terms. They are fetched by `scripts/fetch_kb.py` and aren't redistributed here.
