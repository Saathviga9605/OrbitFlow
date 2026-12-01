import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/newsreader/400.css';
import '@fontsource/ibm-plex-sans/400.css';
import '@fontsource/ibm-plex-sans/500.css';
import '@fontsource/ibm-plex-sans/600.css';
import '@fontsource/ibm-plex-mono/500.css';
import './stage.css';
import { createStage } from './scene.js';
import { verdicts } from '../Trust.jsx';

// Exhibition stage. Every number and beam comes from recorded results; nothing is simulated in the browser.
const FILES = ['flood_replay', 'handover_replay', 'multirun', 'hybrid_handover'];
const IDLE_MS = 90000;
const K = 'rt_sla_violation_servable';
const AI = 'BRIDGE alone';
// [first slot, last slot, ms per slot]; `hold` pauses on the key slot
const ACTS = [
  { id: 'attract', ep: 'flood', from: 0, to: 27, ms: 700, loop: true },
  { id: 'network', nav: 'Network', ep: 'flood', from: 0, to: 27, ms: 380 },
  { id: 'flood', nav: 'Flood', ep: 'flood', from: 22, to: 49, ms: 520 },
  { id: 'rule', nav: 'Rule', ep: 'flood', from: 48, to: 99, ms: 420, hold: 55 },
  { id: 'trust', nav: 'Trust', ep: 'surge', from: 50, to: 99, ms: 260, hold: 71 },
  { id: 'proof', nav: 'Proof', ep: 'surge', from: 72, to: 99, ms: 700, loop: true },
];
const HOLD_MS = 5200;
const AUTO_DWELL = { network: 2500, flood: 3000, rule: 4000, trust: 4500, proof: 14000 };
const EMPTY = new Set();
const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const pct = (v, d = 1) => `${v.toFixed(d)}%`;

function facts(d) {
  const r = d.flood_replay; const m = r.meta; const capFrom = r.events.find((e) => e.id === 'border_power_cap').slot;
  const breaches = {};
  ['OrbitFlow', AI].forEach((n) => {
    breaches[n] = r.runs[n].series.power.map((p, t) => new Set(t >= capFrom ? m.border_cells.filter((c) => p[c] > m.border_cap_w + 1e-6) : []));
  });
  const a = r.audit[55]; const cell = 24;
  const P = d.multirun.conditions['pass:recorded'].policies; const late = (n) => P[n][K].mean * 100;
  const V = verdicts(d);
  return {
    capFrom, breaches, cell, cap: m.border_cap_w,
    proposed: a.proposed.power_w[cell], sent: a.final.power_w[cell], decision: a.decision,
    forced: r.audit.map((x, t) => (t >= 28 && t < 61 && x.constraints.forced_lit.status === 'FAIL' ? (x.constraints.forced_lit.detail.match(/\[(.*?)\]/)?.[1] || '').split(',').map((s) => +s) : [])),
    reviews: r.human_review.length, kp: r.runs.OrbitFlow.kpis, kpAI: r.runs[AI].kpis, kpGreedy: r.runs['Reactive greedy'].kpis,
    late: { fixed: late('Static round-robin'), greedy: late('Reactive greedy'), of: late('OrbitFlow hybrid') },
    wins: V.filter((x) => x.res === 'win').length, losses: V.filter((x) => x.res === 'loss').length, conds: V.length,
    handover: d.handover_replay.episodes.surge.meta.handover_slot, tau: d.handover_replay.tau,
  };
}

function ScoreLine({ ep, tau, slot, handover }) {
  const W = 420; const H = 120; const top = 3;
  const x = (t) => (t / 99) * W; const y = (v) => H - (Math.min(v, top) / top) * H;
  const line = ep.score.slice(0, slot + 1).map((v, t) => `${x(t)},${y(v)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="scoreline" role="img" aria-label={`Unfamiliarity score ${ep.score[slot]}, switch threshold ${tau.toFixed(2)}`}>
      <rect x="0" y="0" width={W} height={y(tau)} className="zone" />
      <line x1="0" x2={W} y1={y(tau)} y2={y(tau)} className="tau" />
      <polyline points={line} className={slot >= handover ? 'sc rule' : 'sc'} />
      <circle cx={x(slot)} cy={y(ep.score[slot])} r="5" className={slot >= handover ? 'dot rule' : 'dot'} />
    </svg>
  );
}

const Bar = ({ name, v, max, cls }) => (
  <div className={`bar ${cls}`}><span>{name}</span><i><b style={{ width: `${Math.max(0.8, (v / max) * 100)}%` }} /></i><em>{pct(v, 2)}</em></div>
);

function Stage({ d }) {
  const F = useMemo(() => facts(d), [d]);
  const [act, setAct] = useState(0);
  const [slot, setSlot] = useState(0);
  const [playing, setPlaying] = useState(!still);
  const [auto, setAuto] = useState(false);
  const [alone, setAlone] = useState(false);
  const [info, setInfo] = useState(false);
  const [noGl, setNoGl] = useState(false);
  const [lost, setLost] = useState(0);
  const canvas = useRef(null); const stage = useRef(null); const tag = useRef(null);
  const A = ACTS[act]; const r = d.flood_replay; const surge = d.handover_replay.episodes.surge.hybrid;
  const ctrl = alone ? AI : 'OrbitFlow';
  const isRule = A.ep === 'surge' && surge.ctrl[slot] === 'rule';

  const go = useCallback((i, isAuto = false) => {
    const n = Math.max(0, Math.min(ACTS.length - 1, i));
    setAct(n); setSlot(still && ACTS[n].hold ? ACTS[n].hold : ACTS[n].from); setAlone(false); setInfo(false); setPlaying(!still); setAuto(isAuto);
  }, []);

  useEffect(() => {
    let s; const el = canvas.current;
    try { s = createStage(el, r.cells, { still }); } catch { setNoGl(true); return undefined; }
    stage.current = s;
    const onLost = (e) => { e.preventDefault(); };
    const onBack = () => setLost((n) => n + 1);   // rebuild the scene after a GPU reset
    el.addEventListener('webglcontextlost', onLost); el.addEventListener('webglcontextrestored', onBack);
    return () => { el.removeEventListener('webglcontextlost', onLost); el.removeEventListener('webglcontextrestored', onBack); s.dispose(); stage.current = null; };
  }, [r, lost]);

  useEffect(() => {
    const s = stage.current; if (!s) return;
    s.setShot(A.id); s.setLabels(A.id === 'rule' ? [{ el: tag.current, cell: F.cell }] : []);
    if (A.ep === 'flood') {
      const run = r.runs[ctrl].series;
      s.setFrame({
        lit: new Set(run.lit[slot]), power: run.power[slot], load: run.q_rt[slot].map((q, i) => q + run.q_nrt[slot][i]),
        emergency: slot >= 28 && slot < 61 ? new Set(r.meta.emergency_cells) : EMPTY,
        border: slot >= F.capFrom ? new Set(r.meta.border_cells) : EMPTY, breach: F.breaches[ctrl][slot], rule: false,
      });
    } else {
      s.setFrame({ lit: new Set(surge.lit[slot]), power: surge.power[slot], load: surge.load[slot], emergency: EMPTY, border: EMPTY, breach: EMPTY, rule: surge.ctrl[slot] === 'rule' });
    }
  }, [A, act, slot, ctrl, r, surge, F, lost]);

  // Slot clock
  useEffect(() => {
    if (!playing) return undefined;
    const end = slot >= A.to;
    if (end && !A.loop) return undefined;
    const id = setTimeout(() => setSlot(end ? A.from : slot + 1), slot === A.hold ? HOLD_MS : A.ms);
    return () => clearTimeout(id);
  }, [playing, slot, A]);

  // Guided tour: move on when an act has finished, then return to the opening screen
  const ended = A.loop || slot >= A.to;
  useEffect(() => {
    if (!auto || !playing || !ended || act === 0) return undefined;
    const id = setTimeout(() => (act === ACTS.length - 1 ? go(0) : go(act + 1, true)), AUTO_DWELL[A.id]);
    return () => clearTimeout(id);
  }, [auto, playing, ended, act, A, go]);

  // Reset for the next visitor (the guided tour counts as activity)
  useEffect(() => {
    let id;
    const arm = () => { clearTimeout(id); id = setTimeout(() => go(0), IDLE_MS); };
    const evs = ['pointerdown', 'pointermove', 'keydown', 'touchstart'];
    if (act !== 0 && !(auto && playing)) { arm(); evs.forEach((e) => window.addEventListener(e, arm)); }
    return () => { clearTimeout(id); evs.forEach((e) => window.removeEventListener(e, arm)); };
  }, [act, auto, playing, go]);

  useEffect(() => {
    const key = (e) => {
      if (e.target.closest?.('button') && (e.key === ' ' || e.key === 'Enter')) return;
      if (['ArrowRight', 'PageDown'].includes(e.key)) { e.preventDefault(); go(act + 1); }
      else if (['ArrowLeft', 'PageUp'].includes(e.key)) { e.preventDefault(); go(act - 1); }
      else if (e.key === ' ') { e.preventDefault(); if (act === 0) go(1, true); else setPlaying((p) => !p); }
      else if (e.key === 'Home' || e.key === 'Escape') go(0);
      else if (e.key.toLowerCase() === 'f') { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.().catch(() => {}); }
      else if (/^[1-5]$/.test(e.key)) go(+e.key);
    };
    window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key);
  }, [act, go]);

  const breachSoFar = (n) => F.breaches[n].slice(0, slot + 1).filter((s) => s.size).length;
  const power = r.runs[ctrl].series.power[slot][F.cell];
  const over = F.breaches[ctrl][slot].has(F.cell);
  const forcedNow = F.forced[slot] || [];
  const forcedCount = F.forced.slice(0, slot + 1).filter((x) => x.length).length;
  const hit55 = slot >= 55;
  const choose = (v) => { setAlone(v); setAuto(false); };

  return (
    <div className={`stage act-${A.id} ${isRule ? 'is-rule' : ''}`}>
      <canvas ref={canvas} aria-label="3D view of a satellite directing beams to 58 areas, from recorded simulation data" role="img" />
      <div className="shade" />
      {noGl && <p className="nogl">3D graphics are unavailable on this computer. The story and figures still work.</p>}
      <header><button className="brand" onClick={() => go(0)}>Orbit<span>Flow</span></button><span className="sim">SIMULATION · RECORDED RUNS</span></header>

      <div ref={tag} className={`tag3d ${over ? 'over' : ''}`} style={{ display: A.id === 'rule' && slot >= F.capFrom && power > 0 && !noGl ? 'block' : 'none' }}>
        <div><b>{power.toFixed(1)} W</b><small>limit {F.cap} W</small></div>
      </div>

      <main key={A.id}>
        {A.id === 'attract' && <>
          <h1>When every second counts,<br />every beam counts.</h1>
          <p>AI for satellite networks that plans ahead, follows the rules, and knows when not to trust itself.</p>
          <div className="row"><button className="primary" onClick={() => go(1, true)}>Start the story</button><button className="ghost" onClick={() => go(1)}>Explore</button></div>
        </>}
        {A.id === 'network' && <>
          <h2>58 areas. 12 beams.<br />A new decision every 10 ms.</h2>
          <p>Taller columns have more data waiting. Each light is a beam the system chose.</p>
          <div className="row"><button className="primary" onClick={() => go(2)}>Trigger the flood</button></div>
        </>}
        {A.id === 'flood' && <>
          <h2>{slot < 28 ? 'Demand is climbing.' : 'A flood is declared.'}</h2>
          <p>{slot < 28 ? 'The forecast looks ahead while demand rises in one area.' : 'Two areas now carry emergency traffic. If the AI leaves one out, OrbitFlow adds a beam.'}</p>
          <div className={`fact ${forcedNow.length ? 'hot' : ''}`}><strong>{forcedCount}</strong><span>AI plans corrected to cover an emergency area{forcedNow.length > 0 && <em>Now: area {forcedNow.join(' and ')}</em>}</span></div>
          <div className="row"><button className="primary" onClick={() => go(3)}>Add a power limit</button></div>
        </>}
        {A.id === 'rule' && <>
          <h2>{slot < F.capFrom ? 'A new rule is coming.' : alone ? 'Without checks, the limit is broken.' : hit55 ? 'The AI asked. The rule decided.' : `New limit: ${F.cap} W.`}</h2>
          {hit55 && !alone
            ? <div className="decision"><div><small>AI asked for</small><strong className="bad">{F.proposed.toFixed(1)} W</strong></div><span>→</span><div><small>OrbitFlow sent</small><strong>{F.sent.toFixed(1)} W</strong></div><p>Audit record · slot 55 · area {F.cell} · {F.decision.toLowerCase()}</p></div>
            : <p>{alone ? 'The same AI, without OrbitFlow’s rule checks.' : 'Yellow areas have a test power limit. It is not a real regulation.'}</p>}
          <div className="toggle" role="group" aria-label="Choose controller"><button aria-pressed={!alone} onClick={() => choose(false)}>OrbitFlow</button><button aria-pressed={alone} onClick={() => choose(true)}>AI without checks</button></div>
          <div className="versus"><div><strong>{breachSoFar('OrbitFlow')}</strong><span>OrbitFlow</span></div><div className="bad"><strong>{breachSoFar(AI)}</strong><span>AI without checks</span></div><p>time slots over the limit so far</p></div>
          <p className="small">{F.reviews} cases in this run flagged for human review. Following the limit has a cost: {pct(F.kp.emergency_served_ratio * 100)} of emergency data served, against {pct(F.kpAI.emergency_served_ratio * 100)} without checks.</p>
          <div className="row"><button className="primary" onClick={() => go(4)}>Surprise the AI</button></div>
        </>}
        {A.id === 'trust' && <>
          <h2>{isRule ? 'It knew when to step back.' : 'What if the AI sees something new?'}</h2>
          <p>{isRule ? `At slot ${F.handover}, a tested rule takes over.` : 'A monitor checks how unfamiliar conditions look.'}</p>
          <div className="owner"><i />{isRule ? 'Tested rule in control' : 'AI in control'}</div>
          <ScoreLine ep={surge} tau={F.tau} slot={slot} handover={F.handover} />
          <p className="small">Unfamiliarity {surge.score[slot].toFixed(2)} · switches at {F.tau.toFixed(2)}. This is a separate surge test, picked because it shows the switch mid-run.</p>
          <div className="row"><button className="primary" onClick={() => go(5)}>See the results</button></div>
        </>}
        {A.id === 'proof' && <>
          <h2>Tested. Measured. Shown in full.</h2>
          <p>Late urgent data that a beam could have delivered</p>
          <div className="bars"><Bar name="Fixed rotation" v={F.late.fixed} max={F.late.fixed} cls="fixed" /><Bar name="Greedy scheduler" v={F.late.greedy} max={F.late.fixed} cls="greedy" /><Bar name="OrbitFlow" v={F.late.of} max={F.late.fixed} cls="of" /></div>
          <div className="fact"><strong>{F.wins}<small>/{F.conds}</small></strong><span>test conditions with less late data than the greedy scheduler, and {F.losses} with more</span></div>
          <p className="small">Bars: 100 simulated runs on a recorded satellite pass. There, the monitor switched to the tested rule from the first slot, so these results come from the rule.</p>
          <div className="row"><button className="primary" onClick={() => go(0)}>Start again</button></div>
        </>}
      </main>

      {act > 0 && <footer>
        <button className="play" onClick={() => { if (slot >= A.to && !A.loop) { setSlot(A.from); setPlaying(true); } else setPlaying(!playing); }} aria-label={slot >= A.to && !A.loop ? 'Replay' : playing ? 'Pause' : 'Play'}>{slot >= A.to && !A.loop ? '↻' : playing ? '❚❚' : '▶'}</button>
        <nav aria-label="Story">{ACTS.slice(1).map((x, i) => <button key={x.id} aria-current={act === i + 1 ? 'step' : undefined} onClick={() => go(i + 1)}>{x.nav}</button>)}</nav>
        <span className="slot">Slot {slot} · {slot * 10} ms <small>slowed down</small></span>
        <button className="ghost mini" aria-expanded={info} onClick={() => setInfo(!info)}>What’s real?</button>
      </footer>}
      {info && <aside role="dialog" aria-label="What is real in this demo">
        <h3>What’s real here?</h3>
        <ul><li>Beams, power, waiting data and scores come from recorded simulation runs. Nothing here controls a real satellite.</li>
          <li>The flood uses the geometry of a real satellite pass. Its demand and events are simulated.</li>
          <li>The flood and the surge are separate tests. The flood run uses the AI and rule checks. The surge run uses the AI and its safety monitor.</li>
          <li>The {F.cap} W limit is a test rule, not a regulation from any authority.</li>
          <li>In the flood run, {pct(F.kp.emergency_served_ratio * 100)} of emergency data was served with OrbitFlow, {pct(F.kpAI.emergency_served_ratio * 100)} with the AI alone and {pct(F.kpGreedy.emergency_served_ratio * 100)} with the greedy scheduler. The last two went over the limit.</li>
          <li>The map location, scale and satellite model are illustrative. Playback is slowed down.</li></ul>
        <button className="primary" onClick={() => setInfo(false)}>Close</button>
      </aside>}
    </div>
  );
}

class Boundary extends React.Component {
  constructor(p) { super(p); this.state = { bad: false }; }
  static getDerivedStateFromError() { return { bad: true }; }
  componentDidCatch() { setTimeout(() => window.location.reload(), 4000); }
  render() { return this.state.bad ? <div className="boot">Restarting…</div> : this.props.children; }
}

function Root() {
  const [d, setD] = useState(null); const [err, setErr] = useState('');
  useEffect(() => {
    Promise.all(FILES.map((f) => fetch(`data/${f}.json`).then((x) => { if (!x.ok) throw new Error(f); return x.text(); }).then((t) => JSON.parse(t.replace(/([:[,]\s*)NaN(?=\s*[,\]}])/g, '$1null')))))
      .then((all) => setD(Object.fromEntries(FILES.map((f, i) => [f, all[i]])))).catch((e) => setErr(e.message));
  }, []);
  if (err) return <div className="boot">Could not load {err}. Close this window and run the start file again.</div>;
  return d ? <Stage d={d} /> : <div className="boot">OrbitFlow</div>;
}

createRoot(document.getElementById('root')).render(<Boundary><Root /></Boundary>);
