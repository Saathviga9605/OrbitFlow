import React, { useMemo, useState } from 'react';
import { HexMap } from './viz.jsx';
import { ScoreChart } from './Trust.jsx';
import { featuresAt, loadMind, rankCells, runMonitor, WHAT_IFS, whatIf } from './mind.js';
import { useI18n } from './i18n.jsx';

const START = 60;   // slot where the changed conditions begin
const signed = (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v)}`;

function Choices({ m }) {
  const { t } = useI18n();
  const [ep, setEp] = useState('calm');
  const [i, setI] = useState(33);          // slot 81, where the guard kept every pick
  const [picked, setPicked] = useState(null);
  const [edit, setEdit] = useState(null);
  const E = m.episodes[ep]; const idx = Math.min(i, E.slots.length - 1); const S = E.slots[idx];
  const f = useMemo(() => featuresAt(m, ep, idx), [m, ep, idx]);
  const base = useMemo(() => rankCells(m, f), [m, f]);
  const ms = useMemo(() => { const t0 = performance.now(); for (let k = 0; k < 20; k++) rankCells(m, f); return (performance.now() - t0) / 20; }, [m]);   // eslint-disable-line react-hooks/exhaustive-deps
  const cell = picked != null && base.order.includes(picked) ? picked : base.order[m.k - 1];   // default: the last cell picked
  const tests = useMemo(() => WHAT_IFS.map((kind) => { const g = whatIf(f, cell, kind); return { kind, r: g && rankCells(m, g) }; }), [m, f, cell]);
  const active = tests.find((x) => x.kind === edit && x.r);
  const now = active ? active.r : base;
  const chosen = now.order.slice(0, m.k);
  const zs = now.order.map((c) => now.z[c]); const hi = Math.max(...zs); const lo = Math.min(...zs);
  const was = base.order.indexOf(cell);
  const top = base.order.slice(0, m.k);
  const added = S.final.filter((c) => !top.includes(c)); const dropped = top.filter((c) => !S.final.includes(c));
  const reset = (fn) => (v) => { fn(v); setEdit(null); };
  const pick = reset(setPicked);

  return (
    <div className="panel" style={{ marginTop: 28 }}>
      <div className="mind-bar">
        <div className="chips">
          {['calm', 'surge'].map((k) => <button key={k} className={`chip ${ep === k ? 'on' : ''}`} aria-pressed={ep === k} onClick={() => reset(setEp)(k)}>{t(`mind.ep_${k}`)}</button>)}
        </div>
        <label className="mind-slot"><span className="mono">{t('ctl.slot')} {S.t}</span>
          <input type="range" min={0} max={E.slots.length - 1} value={idx} onChange={(e) => reset(setI)(+e.target.value)} aria-valuetext={`${t('ctl.slot')} ${S.t}`} />
        </label>
        <span className="mind-live mono"><i />{t('mind.live', { n: m.params.toLocaleString('en-US'), ms: ms.toFixed(1) })}</span>
      </div>
      <div className="mind-grid">
        <div>
          <h4>{t('mind.map_h')}</h4><p className="sub">{t('mind.map_sub')}</p>
          <HexMap cells={m.cells} lit={chosen} load={S.load} loadMax={900} selected={cell} onSelect={(c) => base.order.includes(c) && pick(c)} compact />
          <p className="note" style={{ margin: '10px 0 0' }}>{t('mind.hidden', { n: m.n - base.order.length })}</p>
        </div>
        <div>
          <h4>{t('mind.rank_h')}</h4><p className="sub">{t('mind.rank_sub', { k: m.k })}</p>
          <div className="mind-rank" tabIndex={0} role="group" aria-label={t('mind.rank_h')}>
            {now.order.map((c, r) => (
              <React.Fragment key={c}>
                {r === m.k && <div className="mind-cut"><span>{t('mind.cut')}</span></div>}
                <button dir="ltr" className={`mind-row ${r < m.k ? 'in' : ''} ${c === cell ? 'on' : ''}`} aria-pressed={c === cell} aria-label={t('mind.row_aria', { c, r: r + 1 })} onClick={() => pick(c)}>
                  <span className="mono">{r + 1}</span><b className="mono">{c}</b>
                  <span className="mind-track"><i style={{ width: `${2 + (98 * (now.z[c] - lo)) / (hi - lo || 1)}%` }} /></span>
                  <span className="mono">{now.z[c].toFixed(2)}</span>
                </button>
              </React.Fragment>
            ))}
          </div>
        </div>
        <div>
          <h4>{t('mind.why_h', { c: cell })}</h4><p className="sub">{t(was < m.k ? 'mind.why_in' : 'mind.why_out', { r: was + 1 })}</p>
          <div className="mind-tests" aria-live="polite">
            {tests.map(({ kind, r }) => {
              const to = r ? r.order.indexOf(cell) : was;
              const res = !r ? 'na' : to === was ? 'same' : was < m.k && to >= m.k ? 'lost' : was >= m.k && to < m.k ? 'won' : 'moved';
              return (
                <button key={kind} disabled={!r} aria-pressed={active?.kind === kind} className={`mind-test ${res} ${active?.kind === kind ? 'on' : ''}`} onClick={() => setEdit(edit === kind ? null : kind)}>
                  <span>{t(`mind.if_${kind}`)}</span>
                  {r && <b className="mono" dir="ltr">#{was + 1} → #{to + 1}</b>}
                  <small>{t(`mind.res_${res}`)}</small>
                </button>
              );
            })}
          </div>
          <p className="note">{t('mind.test_note')}</p>
        </div>
      </div>
      <p className={`mind-guard ${added.length || dropped.length ? 'changed' : ''}`}>
        {added.length || dropped.length ? t('mind.guard_changed', { a: added.join(', ') || '–', d: dropped.join(', ') || '–' }) : t('mind.guard_same')}
      </p>

      <h4 style={{ marginTop: 24 }}>{t('mind.sens_h')}</h4>
      <p className="sub">{t('mind.sens_sub', { n: E.slots.length, k: m.k })}</p>
      <div className="mind-sens">
        {Object.entries(E.sensitivity).sort((a, b) => b[1].lost / b[1].n - a[1].lost / a[1].n).map(([kind, s]) => (
          <div key={kind}>
            <span>{t(`mind.if_${kind}`)}</span>
            <span className="race-track" dir="ltr"><span className="race-bar" style={{ width: `${(100 * s.lost) / s.n}%`, background: 'var(--beam)' }} /></span>
            <span className="mono" dir="ltr">{((100 * s.lost) / s.n).toFixed(1)}% <small>({s.lost}/{s.n})</small></span>
          </div>
        ))}
      </div>
      <p className="note" style={{ marginTop: 12 }}>{t('mind.note', { s: E.seed })}</p>
    </div>
  );
}

function Fool({ m }) {
  const { t } = useI18n();
  const [demand, setDemand] = useState(100);
  const [db, setDb] = useState(0);
  const { stats } = m.episodes.calm;
  const [slot, setSlot] = useState(stats.length - 1);
  const { score, ctrl } = useMemo(() => runMonitor(m.monitor, stats, { demand: demand / 100, db, from: START }), [m, stats, demand, db]);
  const hand = ctrl.indexOf('rule'); const changed = demand !== 100 || db !== 0;
  const set = (d, g) => { setDemand(d); setDb(g); setSlot(stats.length - 1); };
  return (
    <div className="panel" style={{ marginTop: 12 }}>
      <h4>{t('mind.fool_h')}</h4><p className="sub">{t('mind.fool_sub', { s: START })}</p>
      <div className="mind-fool">
        <div>
          <label><span>{t('mind.demand')}</span><b className="mono" dir="ltr">{demand}%</b>
            <input type="range" min={50} max={200} step={5} value={demand} onChange={(e) => set(+e.target.value, db)} aria-valuetext={`${demand}%`} /></label>
          <label><span>{t('mind.signal')}</span><b className="mono" dir="ltr">{signed(db)} dB</b>
            <input type="range" min={-6} max={6} step={0.5} value={db} onChange={(e) => set(demand, +e.target.value)} aria-valuetext={`${signed(db)} dB`} /></label>
          <button className="chip" disabled={!changed} onClick={() => set(100, 0)}>{t('mind.reset')}</button>
          <p role="status" className={`mind-verdict ${hand >= 0 ? 'rule' : ''}`}>
            {hand >= 0 ? t('mind.v_rule', { s: hand }) : t(changed ? 'mind.v_ok' : 'mind.v_base')}
          </p>
        </div>
        <ScoreChart score={score} ctrl={ctrl} tau={m.monitor.tau} slot={slot} onSeek={setSlot} />
      </div>
      <p className="note" style={{ marginTop: 12 }}>{t('mind.fool_note')}</p>
    </div>
  );
}

export default function Mind({ d }) {
  const { t } = useI18n();
  const m = useMemo(() => loadMind(d.mind), [d.mind]);
  return (
    <section className="ch" id="mind"><div className="wrap">
      <p className="kicker">{t('mind.kicker')}</p>
      <h2>{t('mind.h2')}</h2>
      <p className="lede">{t('mind.lede')}</p>
      <Choices m={m} />
      <Fool m={m} />
    </div></section>
  );
}
