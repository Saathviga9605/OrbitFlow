import React from 'react';

/* Visual building blocks for the operations console. Data only; every number comes from the suite/governance JSON. */

export function Ring({ value, total, size = 46, stroke = 5, color = 'var(--good)', label }) {
  const r = (size - stroke) / 2; const c = 2 * Math.PI * r; const f = total ? value / total : 0;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label || `${value}/${total}`} className="ring">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--line)" strokeWidth={stroke} />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round"
        strokeDasharray={`${c * f} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} className="ring-arc" />
      <text x="50%" y="52%" dominantBaseline="middle" textAnchor="middle" fill="var(--ink)" fontSize={size * (`${value}/${total}`.length > 4 ? 0.2 : 0.26)} fontFamily="var(--mono)" fontWeight="600">{value}/{total}</text>
    </svg>
  );
}

const CTRL_COLOR = { OrbitFlow: 'var(--beam)', bridge_cap: 'var(--bridge)', bridge_alone: '#6f86a0', reactive: 'var(--reactive)' };

/** One small horizontal-bar card per KPI; OrbitFlow is always the first bar. */
export function KpiBars({ r, t }) {
  const rows = [['OrbitFlow', t('con.c_orbitflow'), r.kpis], ...Object.entries(r.baselines || {}).map(([k, b]) => [k, t(`con.c_${k}`) || b.label, b.kpis])];
  const M = [
    ['rt_sla_violation', 'con.m_late', (v) => `${(v * 100).toFixed(1)}%`, true],
    ['mean_delay_ms', 'con.m_delay', (v) => `${v.toFixed(0)} ms`, true],
    ['cap_violation_slots', 'con.m_breach', (v) => `${v}`, true],
    ['emergency_served_ratio', 'con.m_em', (v) => `${(v * 100).toFixed(0)}%`, false],
  ].filter(([k]) => rows.some(([, , x]) => x[k] != null) && rows.some(([, , x]) => (x[k] ?? 0) !== 0));
  return (
    <div className="kpibars">
      {M.map(([k, lab, fmt, lower]) => {
        const vals = rows.map(([, , x]) => x[k] ?? 0); const max = Math.max(...vals, 1e-9);
        const best = lower ? Math.min(...vals) : Math.max(...vals);
        return (
          <div key={k} className="kpicard">
            <h5>{t(lab)} <span>{t(lower ? 'con.lower' : 'con.higher')}</span></h5>
            {rows.map(([id, name, x]) => (
              <div key={id} className={`kb-row ${id === 'OrbitFlow' ? 'me' : ''}`}>
                <span className="kb-name" title={name}>{name}</span>
                <span className="kb-track"><span className="kb-bar" style={{ width: `${Math.max(2, ((x[k] ?? 0) / max) * 100)}%`, background: CTRL_COLOR[id] || 'var(--ink-3)' }} /></span>
                <span className="kb-val mono" dir="ltr">{fmt(x[k] ?? 0)}{(x[k] ?? 0) === best && <i className="kb-best">★</i>}</span>
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}

export function CheckPills({ checks, t }) {
  return (
    <div className="pills">
      {checks.map((c) => (
        <span key={c.metric} className={`pill ${c.passed ? 'ok' : 'bad'}`} title={`${c.metric} ${c.op} ${c.expected_from ? `${c.expected_from} (${c.expected})` : c.expected} → ${c.actual}`}>
          <b>{c.passed ? '✓' : '✗'}</b> <span dir="ltr">{c.metric.replaceAll('_', ' ')}</span> <code dir="ltr">{typeof c.actual === 'number' ? +c.actual.toFixed(3) : String(c.actual)}</code>
        </span>
      ))}
    </div>
  );
}

const NODE = {
  forecaster: [60, 62], data_validator: [60, 178], network: [220, 120], policy: [390, 52], safety: [390, 188],
  supervisor: [555, 120], guard: [715, 120], explainer: [715, 236],
};
const EDGES = [['data_validator', 'forecaster'], ['forecaster', 'network'], ['data_validator', 'network'], ['network', 'policy'], ['network', 'safety'], ['policy', 'supervisor'], ['safety', 'supervisor'], ['supervisor', 'guard'], ['guard', 'explainer']];

/** The decision pipeline as a node graph; node size follows recorded calls, a red ring marks recorded failures. */
export function AgentGraph({ reg, health, sel, onSel, t }) {
  const byId = Object.fromEntries(reg.map((a) => [a.id, a]));
  return (
    <svg viewBox="0 0 780 290" className="agraph" role="img" aria-label={t('con.graph_aria')}>
      <defs><marker id="arw" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="var(--line-strong)" /></marker></defs>
      {EDGES.filter(([a, b]) => NODE[a] && NODE[b]).map(([a, b]) => {
        const [x1, y1] = NODE[a]; const [x2, y2] = NODE[b]; const dx = x2 - x1; const dy = y2 - y1; const L = Math.hypot(dx, dy);
        return <line key={a + b} x1={x1 + (dx / L) * 40} y1={y1 + (dy / L) * 40} x2={x2 - (dx / L) * 43} y2={y2 - (dy / L) * 43} stroke="var(--line-strong)" strokeWidth="1.6" markerEnd="url(#arw)" className="aflow" />;
      })}
      {Object.entries(NODE).filter(([id]) => byId[id]).map(([id, [x, y]]) => {
        const a = byId[id]; const h = health[id]; const agent = a.kind === 'agent';
        return (
          <g key={id} transform={`translate(${x},${y})`} className={`anode ${sel === id ? 'on' : ''}`} onClick={() => onSel(id)} style={{ cursor: 'pointer' }} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && onSel(id)}>
            <circle r="37" fill="var(--surface)" stroke={agent ? 'var(--beam)' : 'var(--bridge)'} strokeWidth={sel === id ? 3.5 : 2} />
            {h?.failures > 0 && <circle r="41" fill="none" stroke="var(--critical)" strokeWidth="2" strokeDasharray="4 3" />}
            <text y="-1" textAnchor="middle" fill="var(--ink)" fontSize="12" fontWeight="600" fontFamily="var(--sans)">{a.name.split(' ')[0]}</text>
            <text y="14" textAnchor="middle" fill="var(--ink-3)" fontSize="9.5" fontFamily="var(--mono)">{h ? `${h.calls} ${t('con.calls')}` : a.kind}</text>
          </g>
        );
      })}
    </svg>
  );
}

const STATUS_ORDER = ['implemented_in_simulation', 'partial', 'conceptual', 'proposed', 'not_implemented', 'not_applicable'];
const STATUS_COLOR = { implemented_in_simulation: 'var(--good)', partial: 'var(--beam)', conceptual: 'var(--bridge)', proposed: '#8a7fd0', not_implemented: 'var(--critical)', not_applicable: 'var(--line-strong)' };

export function StatusBar({ entries }) {
  const n = entries.length; const counts = STATUS_ORDER.map((s) => [s, entries.filter((e) => e.status === s).length]).filter(([, c]) => c);
  return (
    <div>
      <div className="sbar">{counts.map(([s, c]) => <span key={s} style={{ flex: c, background: STATUS_COLOR[s] }} title={`${s.replaceAll('_', ' ')}: ${c}`}><b>{c}</b></span>)}</div>
      <div className="sbar-key">{counts.map(([s, c]) => <span key={s}><i style={{ background: STATUS_COLOR[s] }} />{s.replaceAll('_', ' ')} · {c}/{n}</span>)}</div>
    </div>
  );
}

export function Maturity({ factors }) {
  return (
    <div className="mat">
      {factors.map((f) => (
        <div key={f.factor} className="mat-row">
          <span className="mat-name">{f.factor}</span>
          <span className="mat-dots">{[1, 2, 3, 4, 5].map((i) => <i key={i} className={i <= f.maturity ? 'on' : ''} />)}</span>
          <span className="mono mat-v">{f.maturity}/5</span>
        </div>
      ))}
    </div>
  );
}

export function HBars({ rows, color = 'var(--beam)' }) {
  const max = Math.max(...rows.map((r) => r.v), 1);
  return (
    <div className="hbars">
      {rows.map((r) => (
        <div key={r.k} className="hb-row"><span className="hb-name mono" title={r.title}>{r.k}</span>
          <span className="hb-track"><span style={{ width: `${(r.v / max) * 100}%`, background: color }} /></span><span className="mono hb-v">{r.v}</span></div>
      ))}
    </div>
  );
}
