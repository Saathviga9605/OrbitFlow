import React, { useEffect, useMemo, useState } from 'react';
import { HexMap, reducedMotion, useWidth } from './viz.jsx';
import { MapView, NONE } from './Net3D.jsx';
import { useI18n } from './i18n.jsx';

export const HY = 'OrbitFlow hybrid';
const pct2 = (v) => `${v.toFixed(2)}%`;

function useTicker(T, { speed = 140 } = {}) {
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!playing) return undefined;
    const id = setInterval(() => setT((v) => { if (v >= T - 1) { setPlaying(false); return v; } return v + 1; }), speed);
    return () => clearInterval(id);
  }, [playing, T, speed]);
  return { t, setT, playing, setPlaying };
}

/* ---------- 1. The safety-net moment ---------- */

export function ScoreChart({ score, ctrl, tau, slot, onSeek }) {
  const { t } = useI18n();
  const [ref, w] = useWidth();
  const H = 190; const P = { l: 34, r: 12, t: 14, b: 24 };
  const T = score.length; const yMax = Math.max(tau * 1.9, ...score.slice(0, slot + 1)) * 1.05;
  const x = (i) => P.l + (i / (T - 1)) * (w - P.l - P.r);
  const y = (v) => P.t + (1 - Math.min(v, yMax) / yMax) * (H - P.t - P.b);
  const upto = score.slice(0, slot + 1);
  const path = upto.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
  const area = upto.length ? `${path}L${x(upto.length - 1)},${y(0)}L${x(0)},${y(0)}Z` : '';
  const hand = ctrl.indexOf('rule');
  const seek = (e) => { const r = e.currentTarget.getBoundingClientRect(); onSeek(Math.max(0, Math.min(T - 1, Math.round(((e.clientX - r.left - P.l) / (r.width - P.l - P.r)) * (T - 1))))); };
  return (
    <div ref={ref} dir="ltr" style={{ width: '100%' }}>
      <svg width={w} height={H} style={{ display: 'block', touchAction: 'none', cursor: 'ew-resize' }} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); seek(e); }} onPointerMove={(e) => e.buttons && seek(e)} role="img" aria-label={t('net.chart_aria')}>
        <defs>
          <linearGradient id="netfill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="var(--ink)" stopOpacity=".18" /><stop offset="1" stopColor="var(--ink)" stopOpacity="0" /></linearGradient>
        </defs>
        <rect x={P.l} y={P.t} width={w - P.l - P.r} height={y(tau) - P.t} fill="var(--warning)" opacity=".07" />
        {hand >= 0 && slot >= hand && <rect x={x(hand)} y={P.t} width={x(slot) - x(hand)} height={H - P.t - P.b} fill="var(--warning)" opacity=".06" />}
        <line x1={P.l} x2={w - P.r} y1={y(tau)} y2={y(tau)} stroke="var(--warning)" strokeDasharray="6 5" strokeWidth="1.5" />
        <text x={w - P.r} y={y(tau) - 6} textAnchor="end" fill="var(--warning)" fontSize="11" fontFamily="var(--mono)">{t('net.threshold')} {tau.toFixed(2)}</text>
        <line x1={P.l} x2={w - P.r} y1={y(0)} y2={y(0)} stroke="var(--line-strong)" />
        {[0, 25, 50, 75, 99].map((s) => <text key={s} x={x(s)} y={H - 6} textAnchor="middle" fill="var(--ink-3)" fontSize="10" fontFamily="var(--mono)">{s}</text>)}
        <path d={area} fill="url(#netfill)" />
        <path d={path} fill="none" stroke={slot >= hand && hand >= 0 ? 'var(--warning)' : 'var(--beam)'} strokeWidth="2.2" strokeLinejoin="round" />
        {hand >= 0 && slot >= hand && <g transform={`translate(${x(hand)},${y(score[hand])})`}><circle r="9" fill="var(--warning)" opacity=".25" className="pulse" /><circle r="4.5" fill="var(--warning)" /></g>}
        <line x1={x(slot)} x2={x(slot)} y1={P.t} y2={H - P.b} stroke="var(--ink)" opacity=".35" />
        <text x={P.l - 6} y={y(0) + 4} textAnchor="end" fill="var(--ink-3)" fontSize="10" fontFamily="var(--mono)">0</text>
      </svg>
    </div>
  );
}

function Race({ rows, max }) {
  return (
    <div className="race" dir="ltr">
      {rows.map((r) => (
        <div key={r.key} className={`race-row ${r.lead ? 'lead' : ''}`}>
          <span className="race-name">{r.name}</span>
          <span className="race-track"><span className="race-bar" style={{ width: `${Math.max(1.5, (r.v / max) * 100)}%`, background: r.color }} /></span>
          <span className="race-val mono">{pct2(r.v)}</span>
        </div>
      ))}
    </div>
  );
}

export function SafetyNet({ d }) {
  const { t } = useI18n();
  const R = d.handover_replay;
  const [ep, setEp] = useState('surge');
  const E = R.episodes[ep]; const T = E.hybrid.score.length;
  const { t: slot, setT, playing, setPlaying } = useTicker(T);
  useEffect(() => { setT(reducedMotion() ? T - 1 : 0); setPlaying(!reducedMotion()); }, [ep]);   // eslint-disable-line react-hooks/exhaustive-deps
  const H = E.hybrid; const rule = H.ctrl[slot] === 'rule';
  const hand = H.ctrl.indexOf('rule');
  const late = { hy: H.late_pct[slot], br: E.bridge.late_pct[slot], re: E.reactive.late_pct[slot] };
  const max = Math.max(1, ...['hybrid', 'bridge', 'reactive'].map((k) => Math.max(...E[k].late_pct.slice(5)))) * 1.08;
  const best = Math.min(late.hy, late.br, late.re);
  const rows = [
    { key: 'hy', name: 'OrbitFlow', v: late.hy, color: rule ? 'var(--warning)' : 'var(--beam)', lead: late.hy === best },
    { key: 'br', name: t('ctrl.alone_ai'), v: late.br, color: 'var(--bridge)', lead: late.br === best && late.hy !== best },
    { key: 're', name: t('ctrl.reactive'), v: late.re, color: 'var(--reactive)', lead: late.re === best && late.hy !== best && late.br !== best },
  ];
  return (
    <section className="ch" id="trust"><div className="wrap">
      <p className="kicker">{t('net.kicker')}</p>
      <h2>{t('net.h2')}</h2>
      <p className="lede">{t('net.lede')}</p>
      <div className="panel net-panel" style={{ marginTop: 28 }}>
        <div className="chips" style={{ marginBottom: 14 }}>
          {['calm', 'surge', 'storm'].map((k) => <button key={k} className={`chip ${ep === k ? 'on' : ''}`} onClick={() => setEp(k)}>{t(`net.ep_${k}`)}</button>)}
        </div>
        <div className="net-grid">
          <div className={`net-map ${rule ? 'is-rule' : ''}`}>
            <MapView cells={R.cells} shot="trust" label={t('net.view_aria', { s: slot })}
              frame={{ lit: new Set(H.lit[slot]), power: H.power[slot], load: H.load[slot], emergency: NONE, border: NONE, breach: NONE, rule }}
              map2d={<HexMap cells={R.cells} lit={H.lit[slot]} power={H.power[slot]} load={H.load[slot]} loadMax={900} beams />}>
              <div className={`net-badge ${rule ? 'rule' : 'ai'}`} key={rule ? 'r' : 'a'} role="status">
                <span className="dot" />{rule ? t('net.badge_rule') : t('net.badge_ai')}
              </div>
            </MapView>
          </div>
          <div className="net-side">
            <h4>{t('net.score_h')}</h4>
            <p className="sub">{t('net.score_sub')}</p>
            <ScoreChart score={H.score} ctrl={H.ctrl} tau={R.tau} slot={slot} onSeek={(s) => { setPlaying(false); setT(s); }} />
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', margin: '10px 0 16px' }}>
              <button className="play" onClick={() => { if (slot >= T - 1) setT(0); setPlaying(!playing); }} aria-label={playing ? t('ctl.pause') : t('ctl.play')}>{playing ? '❚❚' : '▶'}</button>
              <span className="mono" style={{ color: 'var(--ink-3)', fontSize: 13 }}>{t('ctl.slot')} {slot} / {T - 1}</span>
            </div>
            <h4>{t('net.race_h')}</h4>
            <p className="sub">{t('net.race_sub')}</p>
            <Race rows={rows} max={max} />
          </div>
        </div>
        <p className="insight" style={{ fontSize: 19 }}>{t(`net.ins_${ep}`, { s: hand, a: pct2(E.hybrid.final), b: pct2(E.bridge.final), c: pct2(E.reactive.final) })}</p>
        <p className="note">{t('net.note', { s: E.meta.seed })}</p>
      </div>
    </div></section>
  );
}

/* ---------- 2. 18-of-20 scoreboard ---------- */

export const ALL_CONDS = ['pass:recorded', 'pass:arrivals', 'kind:normal', 'kind:block', 'kind:event_surge', 'kind:bursty', 'kind:mixed',
  'intensity:0.5', 'intensity:0.75', 'intensity:1.25', 'intensity:1.5', 'channel:-6dB', 'channel:-3dB', 'channel:+3dB',
  'outage:0.1', 'outage:0.25', 'pass_shift:-20', 'pass_shift:20', 'init_backlog:5ms', 'init_backlog:50ms'];
const K = 'rt_sla_violation_servable';

export function verdicts(d) {
  const C = d.multirun.conditions; const h = d.hybrid_handover?.conditions || {};
  return ALL_CONDS.filter((k) => C[k]).map((k) => {
    const P = C[k].policies; const c = C[k].vs_reactive[K][HY]; const v = P[HY][K].mean; const r = P['Reactive greedy'][K].mean;
    const sig = (c.p_holm ?? 1) < 0.05; const res = !sig ? 'tie' : v < r ? 'win' : 'loss';
    const best = v <= Math.min(...Object.values(P).map((p) => p[K].mean)) + 0.0002;
    return { k, v: v * 100, r: r * 100, res, best, rule: (h[k]?.rule_share ?? 0) > 0.5 };
  });
}

export function Scoreboard({ d, onPick, picked }) {
  const { t } = useI18n();
  const V = useMemo(() => verdicts(d), [d]);
  const w = V.filter((x) => x.res === 'win').length; const l = V.filter((x) => x.res === 'loss').length; const b = V.filter((x) => x.best).length;
  return (
    <div className="panel" style={{ marginTop: 28 }}>
      <div className="score-head">
        <div className="score-big"><span className="mono">{w}</span><small>/ {V.length}</small></div>
        <div><h4>{t('board.h')}</h4><p className="sub" style={{ margin: 0 }}>{t('board.sub', { w, l, n: V.length, b })}</p></div>
      </div>
      <div className="board">
        {V.map((x, i) => (
          <button key={x.k} className={`tile ${x.res} ${picked === x.k ? 'on' : ''}`} style={{ '--i': i }} onClick={() => onPick(x.k)} title={t('board.tile_title')}>
            <span className="tile-name">{t(`cond.${x.k}`)}</span>
            <span className="tile-nums mono" dir="ltr"><b>{x.v.toFixed(2)}%</b> <span>vs {x.r.toFixed(2)}%</span></span>
            <span className="tile-foot">
              <span className={`who ${x.rule ? 'rule' : 'ai'}`}>{x.rule ? t('board.by_rule') : t('board.by_ai')}</span>
              {x.best && <span className="crown" aria-label={t('board.best')}>★</span>}
            </span>
          </button>
        ))}
      </div>
      <p className="note" style={{ marginTop: 12 }}>
        <span className="key win" /> {t('board.k_win')} · <span className="key loss" /> {t('board.k_loss')} · ★ {t('board.best')} · {t('hand.note')}
      </p>
    </div>
  );
}

/* ---------- 3. Stress explorer ---------- */

export const AXES = [
  { id: 'type', opts: [['pass:recorded', 'pass:recorded'], ['pass:arrivals', 'pass:arrivals'], ['kind:normal', 'kind:normal'], ['kind:block', 'kind:block'], ['kind:event_surge', 'kind:event_surge'], ['kind:bursty', 'kind:bursty'], ['kind:mixed', 'kind:mixed']], chips: true },
  { id: 'load', opts: [['intensity:0.5', '×0.5'], ['intensity:0.75', '×0.75'], ['pass:recorded', '×1'], ['intensity:1.25', '×1.25'], ['intensity:1.5', '×1.5']] },
  { id: 'channel', opts: [['channel:-6dB', '−6 dB'], ['channel:-3dB', '−3 dB'], ['pass:recorded', '0 dB'], ['channel:+3dB', '+3 dB']] },
  { id: 'outage', opts: [['pass:recorded', '0%'], ['outage:0.1', '10%'], ['outage:0.25', '25%']] },
  { id: 'shift', opts: [['pass_shift:-20', '−20'], ['pass:recorded', '0'], ['pass_shift:20', '+20']] },
  { id: 'backlog', opts: [['pass:recorded', '—'], ['init_backlog:5ms', '5 ms'], ['init_backlog:50ms', '50 ms']] },
];
export const axisOf = (k) => AXES.find((a) => a.id !== 'type' && a.opts.some(([c]) => c === k) && k !== 'pass:recorded') || AXES[0];

const RACERS = [['Reactive greedy', 'ctrl.reactive', 'var(--reactive)'], ['Heuristic-predictive', 'ctrl.rule', 'var(--warning)'], ['BRIDGE', 'ctrl.alone_ai', 'var(--bridge)'], [HY, 'ctrl.hybrid', 'var(--beam)']];

export function Explorer({ d, cond, setCond }) {
  const { t } = useI18n();
  const C = d.multirun.conditions;
  const axis = axisOf(cond);
  const [ax, setAx] = useState(axis.id);
  useEffect(() => setAx(axisOf(cond).id), [cond]);
  const A = AXES.find((a) => a.id === ax);
  const idx = Math.max(0, A.opts.findIndex(([c]) => c === cond));
  const P = C[cond].policies;
  const vals = RACERS.map(([k, l, c]) => ({ k, name: t(l), color: c, v: P[k][K].mean * 100, delay: P[k].mean_delay_ms.mean }));
  const max = Math.max(...vals.map((v) => v.v)) * 1.12;
  const lo = Math.min(...vals.map((v) => v.v)); const isWin = (v) => v.v <= lo + 0.02;
  const hand = d.hybrid_handover?.conditions?.[cond];
  return (
    <div className="panel" style={{ marginTop: 12 }}>
      <h4>{t('xp.h')}</h4><p className="sub">{t('xp.sub')}</p>
      <div className="chips" style={{ marginBottom: 12 }}>
        {AXES.map((a) => <button key={a.id} className={`chip ${ax === a.id ? 'on' : ''}`} onClick={() => { setAx(a.id); setCond(a.id === 'type' ? 'pass:recorded' : a.opts.find(([c]) => c !== 'pass:recorded')[0]); }}>{t(`xp.ax_${a.id}`)}</button>)}
      </div>
      {A.chips
        ? <div className="chips" style={{ marginBottom: 16 }}>{A.opts.map(([c]) => <button key={c} className={`chip ${cond === c ? 'on' : ''}`} onClick={() => setCond(c)}>{t(`cond.${c}`)}</button>)}</div>
        : <div className="xp-slider" dir="ltr">
            <input type="range" min={0} max={A.opts.length - 1} step={1} value={idx} onChange={(e) => setCond(A.opts[+e.target.value][0])} aria-label={t(`xp.ax_${A.id}`)} />
            <div className="xp-ticks">{A.opts.map(([c, lab], i) => <button key={c} className={i === idx ? 'on' : ''} onClick={() => setCond(c)}>{lab}</button>)}</div>
          </div>}
      <div className="xp-race" dir="ltr">
        {vals.map((v) => (
          <div key={v.k} className={`xp-row ${isWin(v) ? 'win' : ''}`}>
            <span className="xp-name">{v.name}{isWin(v) && <span className="xp-crown"> ★</span>}</span>
            <span className="xp-track"><span className="xp-bar" style={{ width: `${(v.v / max) * 100}%`, background: v.color }} /></span>
            <span className="xp-val mono">{pct2(v.v)}</span>
            <span className="xp-delay mono">{v.delay.toFixed(0)} ms</span>
          </div>
        ))}
      </div>
      <p className="note" style={{ marginTop: 10 }}>{t('xp.foot', { c: t(`cond.${cond}`), h: hand ? Math.round(hand.handover_rate * 100) : 0, n: P[HY][K].n })}</p>
    </div>
  );
}
