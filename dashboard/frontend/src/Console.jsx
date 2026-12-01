import React, { useState } from 'react';
import { useApi } from './fx.jsx';
import { useI18n } from './i18n.jsx';
import { AgentGraph, CheckPills, HBars, KpiBars, Maturity, Ring, StatusBar } from './ConsoleViz.jsx';

// Operations console. Everything shown comes from results/scenario_suite.json and results/governance.json
// (written by scripts/run_suite.py) or from a live API run. Nothing here is typed in by hand.

const TABS = ['scenarios', 'agents', 'policies', 'standards', 'validation'];
const DECISION_COLOR = { APPROVED: 'var(--line-strong)', REPAIRED: 'var(--bridge)', FALLBACK: 'var(--critical)' };
const STATUS_TAG = { implemented_in_simulation: 'good', partial: 'warning', conceptual: '', proposed: '', not_implemented: 'critical', not_applicable: '' };
const pct = (v) => (v == null ? '–' : `${(v * 100).toFixed(1)}%`);
const num = (v, d = 1) => (v == null ? '–' : Number(v).toFixed(d));

function Tag({ ok, children, kind }) {
  return <span className={`tag ${kind ?? (ok ? 'good' : 'critical')}`}>{children}</span>;
}

function DecisionStrip({ series, T }) {
  const n = series.decision.length; const w = 100 / n;
  const hr = new Set(series.human_review_slots);
  return (
    <svg viewBox="0 0 100 14" preserveAspectRatio="none" className="dstrip" role="img" aria-label={T('decision_strip')}>
      {series.decision.map((d, i) => <rect key={i} x={i * w} y={3} width={w * 0.9} height={8} fill={DECISION_COLOR[d] || 'var(--line)'}><title>{`${T('slot')} ${i}: ${d}${series.conflicts[i] ? ` · ${series.conflicts[i]} ${T('conflicts')}` : ''}`}</title></rect>)}
      {series.conflicts.map((c, i) => (c ? <rect key={`c${i}`} x={i * w} y={0} width={w * 0.9} height={2} fill="var(--warning)" /> : null))}
      {series.decision.map((_, i) => (hr.has(i) ? <rect key={`h${i}`} x={i * w} y={12} width={w * 0.9} height={2} fill="var(--beam)" /> : null))}
    </svg>
  );
}

function KpiTable({ r, T }) {
  const rows = [['OrbitFlow', r.kpis], ...Object.values(r.baselines || {}).map((b) => [b.label, b.kpis]), ...(r.reference ? [[r.reference.label, r.reference.kpis]] : [])];
  return (
    <div className="tablewrap"><table className="ops">
      <thead><tr><th /><th>{T('late')}</th><th>{T('delay')}</th><th>Mbps</th><th>{T('emergency_served')}</th><th>{T('breaches')}</th><th>{T('human_reviews')}</th></tr></thead>
      <tbody>{rows.map(([name, k]) => <tr key={name}><td>{name}</td><td className="mono">{pct(k.rt_sla_violation)}</td><td className="mono">{num(k.mean_delay_ms)} ms</td><td className="mono">{num(k.throughput_mbps)}</td><td className="mono">{k.emergency_served_ratio ? pct(k.emergency_served_ratio) : '–'}</td><td className="mono">{k.cap_violation_slots}</td><td className="mono">{k.human_reviews}</td></tr>)}</tbody>
    </table></div>
  );
}

function TraceView({ samples, T, tr }) {
  const [i, setI] = useState(0);
  if (!samples?.length) return null;
  const s = samples[Math.min(i, samples.length - 1)];
  return (
    <div className="panel" style={{ marginTop: 12 }}>
      <h4>{T('trace')}</h4>
      <div className="chips" style={{ margin: '8px 0' }}>{samples.map((x, j) => <button key={x.slot} className={`chip ${j === i ? 'on' : ''}`} onClick={() => setI(j)}>{T('slot')} {x.slot} · {x.trigger}</button>)}</div>
      <p className="note">{tr(s.decision)} · proposed {JSON.stringify(s.proposed.power_w)} W → final {JSON.stringify(s.final.power_w)} W</p>
      <ol className="steps">{s.trace.map((st, j) => (
        <li key={j}><span className="tag">{st.agent}</span> <b className="mono">{st.action}</b>{st.output?.status ? <> <Tag kind={st.output.status === 'PASS' ? 'good' : st.output.status === 'FAIL' ? 'critical' : 'warning'}>{tr(st.output.status)}</Tag></> : null}
          <div className="note">{st.rationale}</div>
          {st.citations?.[0] && <div className="quote">“{st.citations[0].quote}” <span className="note">— {st.citations[0].title}, p.{st.citations[0].page}</span></div>}
        </li>))}</ol>
    </div>
  );
}

function ScenarioBody({ r, T, tr, lang }) {
  if (r.profiles) {
    return (<div className="tablewrap"><table className="ops"><thead><tr><th>{T('profile')}</th><th>{T('cap')}</th><th>{T('exemption')}</th><th>{T('emergency_served')}</th><th>{T('breaches')}</th><th>exempted</th><th>{T('human_reviews')}</th><th>{T('delay')}</th></tr></thead>
      <tbody>{r.profile_effect.table.map((x) => <tr key={x.profile}><td className="mono">{x.profile}</td><td className="mono">{x.cap_w} W</td><td>{tr(x.exemption)}</td><td className="mono">{pct(x.emergency_served_ratio)}</td><td className="mono">{x.cap_violation_slots}</td><td className="mono">{x.exempted_slots}</td><td className="mono">{x.human_reviews}</td><td className="mono">{num(x.mean_delay_ms)} ms</td></tr>)}</tbody></table>
      <p className="note">Proposals identical before slot {r.profile_effect.cap_onset_slot}: <b>{String(r.profile_effect.pre_cap_identical)}</b>. Same seed, demand, channel and checkpoint for every row.</p></div>);
  }
  if (r.matrix) {
    const m = r.matrix.results;
    return (<div className="tablewrap"><table className="ops"><thead><tr><th>context</th>{Object.keys(m.normal).map((p) => <th key={p}>{p}</th>)}</tr></thead>
      <tbody>{Object.entries(m).map(([ctx, byP]) => <tr key={ctx}><td>{ctx}</td>{Object.values(byP).map((v, i) => <td key={i} className="mono">{pct(v.kpis.emergency_served_ratio || null)} · {num(v.kpis.mean_delay_ms)} ms · {v.kpis.human_reviews} HR · {v.exempted_slots} ex</td>)}</tr>)}</tbody></table>
      <p className="note">Model parameter checksum: <code>{r.matrix.model_param_sha.join(', ')}</code></p></div>);
  }
  if (r.multilingual) {
    return (<div className="grid g2" style={{ marginTop: 0 }}>{Object.entries(r.multilingual.per_language).map(([l, v]) => (
      <div key={l} className="panel" dir={l === 'ar' ? 'rtl' : 'ltr'} lang={l}><h4>{l}</h4><p className="quote" style={{ borderColor: 'var(--beam)' }}>{v.input}</p>
        <p className="note" dir="ltr">→ {v.interpreted.scenario_id} · {v.interpreted.profile_id} · {JSON.stringify(v.interpreted.params)} · {pct(v.kpis.emergency_served_ratio)}</p>
        <ul className="explain">{v.explanation.slice(1, -1).map((s) => <li key={s}>{s}</li>)}</ul></div>))}</div>);
  }
  return <KpiTable r={r} T={T} />;
}

function Scenarios({ suite, T, tr, lang, scen, t }) {
  const up = useApi();
  const [sel, setSel] = useState(0);
  const [live, setLive] = useState({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const base = suite.scenarios[sel];
  const r = live[base.id] || base;
  const run = async () => {
    setBusy(true); setErr(null);
    try {
      const x = await fetch(`/api/scenarios/${base.id}/run`, { method: 'POST' });
      if (!x.ok) throw new Error(`server returned ${x.status}`);
      const j = await x.json(); setLive({ ...live, [base.id]: { ...j, _live: true } });
    } catch (e) { setErr(String(e.message)); }
    setBusy(false);
  };
  const passed = r.checks.filter((c) => c.passed).length;
  const special = r.profiles || r.matrix || r.multilingual;
  return (
    <>
      <div className="scgrid" role="tablist" style={{ marginTop: 20 }}>{suite.scenarios.map((s, i) => {
        const ok = s.checks.filter((c) => c.passed).length;
        return (
          <button key={s.id} role="tab" aria-selected={i === sel} className={`sccard ${i === sel ? 'on' : ''} ${s.passed ? 'pass' : 'fail'}`} onClick={() => setSel(i)}>
            <Ring value={ok} total={s.checks.length} size={40} stroke={4} color={s.passed ? 'var(--good)' : 'var(--critical)'} />
            <span className="sc-id mono">{s.id.split('_')[0]}</span>
            <span className="sc-title">{scen(s.id, s.title)}</span>
          </button>
        );
      })}</div>
      <div className="panel" style={{ marginTop: 14 }}>
        <div className="sc-head">
          <Ring value={passed} total={r.checks.length} size={64} stroke={6} color={r.passed ? 'var(--good)' : 'var(--critical)'} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <h3 className="sc-h">{scen(r.id, r.title)}</h3>
            <p className="note" style={{ margin: 0 }}>{passed}/{r.checks.length} {T('observed')} · {r._live ? <Tag kind="good">{T('live')}</Tag> : T('precomputed')} · seed {r.seed}</p>
          </div>
          <button className="cue" style={{ margin: 0 }} disabled={!up || busy} onClick={run}>{busy ? T('running') : T('run_live')}</button>
        </div>
        {up === false && <p className="note">{T('api_off')}</p>}
        {err && <p className="note" style={{ color: 'var(--critical)' }}>{err}</p>}
        <CheckPills checks={r.checks} t={t} />
        {r.series && <div style={{ marginTop: 18 }}><h4>{T('decision_strip')}</h4>
          <DecisionStrip series={r.series} T={T} />
          <p className="note"><span style={{ color: 'var(--line-strong)' }}>■</span> {tr('APPROVED')} <span style={{ color: 'var(--bridge)' }}>■</span> {tr('REPAIRED')} <span style={{ color: 'var(--critical)' }}>■</span> {tr('FALLBACK')} · <span style={{ color: 'var(--warning)' }}>▔</span> {T('conflicts')} · <span style={{ color: 'var(--beam)' }}>▁</span> {T('human_reviews')}</p></div>}
        <h4 style={{ marginTop: 18 }}>{T('metrics')}</h4>
        {special ? <ScenarioBody r={r} T={T} tr={tr} lang={lang} /> : <KpiBars r={r} t={t} />}
        {r.forecast && <p className="note">Forecast MAE {num(r.forecast.gated_mae_mbps, 3)} Mbps (raw {num(r.forecast.raw_mae_mbps, 3)}, repeat-last {num(r.forecast.persistence_mae_mbps, 3)}); gate fallback on {pct(r.forecast.gated_share)} of cell-slots. {r.forecast.note}.</p>}
        <details className="more"><summary>{t('con.reasoning')}</summary>
          <div className="grid g2" style={{ marginTop: 8 }}>
            <div>
              <p className="sub" dir="ltr" lang="en">{r.description}</p>
              <p className="note"><b>{T('simulated')}:</b> <span dir="ltr" lang="en">{(r.simulated || []).join('; ')}</span></p>
              <p className="note"><b>{T('expected')}:</b> <span dir="ltr" lang="en">{r.expected}</span></p>
              <ul className="checks">{r.checks.map((c) => <li key={c.metric}><Tag ok={c.passed}>{c.passed ? T('observed') : T('not_observed')}</Tag> <code dir="ltr">{c.metric} {c.op} {String(c.expected_from ? `${c.expected_from} (${c.expected})` : c.expected)}</code> → <b className="mono">{String(c.actual)}</b></li>)}</ul>
              <p className="note" dir="ltr">{T('reproduce')}: <code>{r.reproducibility.command}</code></p>
            </div>
            <div>
              <h4>{T('explanation')}</h4>
              <ul className="explain">{(r.explanation[lang] || r.explanation.en).map((x) => <li key={x}>{x}</li>)}</ul>
              <p className="note"><b>{T('limitations')}:</b> <span dir="ltr" lang="en">{r.limitations}</span></p>
            </div>
          </div>
          {!special && <KpiTable r={r} T={T} />}
          <TraceView samples={r.trace_samples} T={T} tr={tr} />
        </details>
      </div>
      <Interpret T={T} lang={lang} up={up} />
    </>
  );
}

function Interpret({ T, lang, up }) {
  const [text, setText] = useState('');
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const go = async (e) => {
    e.preventDefault(); setBusy(true); setErr(null);
    try {
      const x = await fetch(`/api/interpret?text=${encodeURIComponent(text)}`, { method: 'POST' });
      if (!x.ok) throw new Error(`server returned ${x.status}`);
      setRes(await x.json());
    } catch (e2) { setErr(String(e2.message)); }
    setBusy(false);
  };
  const it = res?.interpreted;
  return (
    <div className="panel" style={{ marginTop: 12 }}>
      <h4>{T('ask_label')}</h4>
      <form className="askform" onSubmit={go} style={{ marginTop: 8 }}>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={500} placeholder="حاكِ فيضاناً مع حد قدرة 16 واط وفق ملف الإمارات" aria-label={T('ask_label')} dir="auto" />
        <button className="cue" style={{ margin: 0 }} disabled={!up || busy || !text.trim()}>{busy ? T('running') : T('ask_button')}</button>
      </form>
      {up === false && <p className="note">{T('api_off')}</p>}
      {err && <p className="note" style={{ color: 'var(--critical)' }}>{err}</p>}
      {it && <p className="note" dir="ltr">{T('interpreted_as')}: language <b>{it.language}</b> · scenario <b>{it.scenario_id ?? '–'}</b> · profile <b>{it.profile_id ?? '–'}</b> · {JSON.stringify(it.params)} · matched {JSON.stringify(it.matched_terms)} <span className="note">({it.method})</span></p>}
      {it && !it.understood && <p className="note">{T('not_understood')}</p>}
      {res?.result && <ul className="explain" dir={res.language === 'ar' ? 'rtl' : 'ltr'} lang={res.language}>{res.result.explanation[res.language].map((s) => <li key={s}>{s}</li>)}</ul>}
    </div>
  );
}

function Agents({ gov, T, t }) {
  const h = gov.health_snapshot?.agent_health || {};
  const [sel, setSel] = useState('network');
  const a = gov.registry.find((x) => x.id === sel) || gov.registry[0];
  return (
    <>
      <div className="panel" style={{ marginTop: 20 }}>
        <h4>{t('con.graph_h')}</h4><p className="sub">{t('con.graph_sub')}</p>
        <AgentGraph reg={gov.registry} health={h} sel={sel} onSel={setSel} t={t} />
        <p className="note"><span style={{ color: 'var(--beam)' }}>○</span> {t('con.k_agent')} · <span style={{ color: 'var(--bridge)' }}>○</span> {t('con.k_comp')} · <span style={{ color: 'var(--critical)' }}>◌</span> {t('con.k_fail')}</p>
      </div>
      <div className="grid g2" style={{ marginTop: 12 }}>
        <div className={`agent ${a.kind === 'agent' ? 'active' : ''}`} dir="ltr" lang="en" style={{ minHeight: 0 }}>
          <h5>{a.name} <span className="tag">{a.kind}</span> {a.required && <span className="tag">required</span>} {!a.enabled && <span className="tag critical">disabled</span>}</h5>
          <div className="role">{a.technique}</div>
          <div className="perm"><b className="ok">✓</b><div>{a.allowed_actions.map((x) => <span key={x} className="chipmini ok">{x}</span>)}</div></div>
          <div className="perm"><b className="no">✗</b><div>{a.prohibited_actions.map((x) => <span key={x} className="chipmini no">{x}</span>)}</div></div>
          <p><b>{T('fallback')}:</b> <code>{a.fallback ?? '—'}</code> {a.timeout_ms ? <span className="tag">{a.timeout_ms} ms</span> : null}</p>
          <details className="more"><summary>{T('failure_modes')}</summary><ul className="note">{a.failure_modes.map((x) => <li key={x}>{x}</li>)}</ul></details>
        </div>
        <div className="panel">
          <h4>{T('health')}</h4>
          {h[a.id] ? <div className="stats" style={{ marginTop: 10 }}>
            <div className="stat"><b>{h[a.id].calls}</b><span>{t('con.calls')}</span></div>
            <div className="stat"><b style={{ color: h[a.id].failures ? 'var(--critical)' : undefined }}>{h[a.id].failures}</b><span>{t('con.failures')}</span></div>
            <div className="stat"><b style={{ color: h[a.id].fallbacks ? 'var(--warning)' : undefined }}>{h[a.id].fallbacks}</b><span>{t('con.fallbacks')}</span></div>
          </div> : <p className="note">{t('con.no_health')}</p>}
        </div>
      </div>
    </>
  );
}

function Policies({ gov, T, tr, t }) {
  const up = useApi();
  const [i, setI] = useState(0);
  const [cap, setCap] = useState(null);
  const [ex, setEx] = useState('');
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);
  const p = gov.profiles[i]; const v = p.validation; const bc = p.operating_constraints.border_power_cap;
  const run = async () => {
    setBusy(true);
    const q = new URLSearchParams({ profile: p.profile_id, ...(cap ? { cap_w: cap } : {}), ...(ex ? { exemption: ex } : {}) });
    try { const x = await fetch(`/api/policy/run?${q}`, { method: 'POST' }); setRes(x.ok ? await x.json() : { error: x.status }); } catch (e) { setRes({ error: String(e) }); }
    setBusy(false);
  };
  return (
    <>
      <div className="chips" style={{ marginTop: 20 }}>{gov.profiles.map((x, j) => <button key={x.profile_id} className={`chip ${j === i ? 'on' : ''}`} onClick={() => { setI(j); setRes(null); setCap(null); setEx(''); }}>{x.jurisdiction} · {x.title}</button>)}</div>
      <div className="grid g2" style={{ marginTop: 16 }}>
        <div className="panel" dir="ltr" lang="en">
          <h4>{p.title} <span className="tag warning">{p.status}</span> <span className="tag">v{p.version}</span></h4>
          <p className="sub">{T('illustrative')} · {p.effective_date} · <code>{p.file}</code> · fingerprint <code>{p.fingerprint}</code></p>
          <div className="stats" style={{ marginTop: 10 }}>
            <div className="stat"><b>{bc.enabled ? `${bc.cap_w} W` : '—'}</b><span>{T('cap')}</span></div>
            <div className="stat"><b>{p.human_oversight.sustained_shortfall_slots}</b><span>{t('con.p_review')}</span></div>
            <div className="stat"><b>{p.resilience.fail_closed_cap_w} W</b><span>{t('con.p_failclosed')}</span></div>
          </div>
          <details className="more"><summary>{T('provenance')}</summary><p className="note"><b>{T('provenance')}:</b> {p.provenance_note}</p>
          <table className="ops"><tbody>
            <tr><td>{T('cap')}</td><td className="mono">{bc.enabled ? `${bc.cap_w} W on cells ${bc.cells.join(', ')} from slot ${bc.onset_slot}` : 'off'}</td></tr>
            <tr><td>{T('exemption')}</td><td>{tr(p.operating_constraints.emergency_exemption)}</td></tr>
            <tr><td>human review after shortfall</td><td className="mono">{p.human_oversight.sustained_shortfall_slots} slots</td></tr>
            <tr><td>fail-closed cap</td><td className="mono">{p.resilience.fail_closed_cap_w} W</td></tr>
            <tr><td>conservative mode above</td><td className="mono">{pct(p.resilience.max_bad_telemetry_share)} bad telemetry</td></tr>
          </tbody></table></details>
          {v.conflicts.map((c) => <p key={c.id} className="note"><Tag kind="warning">{T('detected_conflicts')}</Tag> {c.between.join(' × ')} on cells {c.cells.join(', ')}: {c.resolution}</p>)}
          {v.warnings.map((w) => <p key={w} className="note"><Tag kind="warning">{T('warnings')}</Tag> {w}</p>)}
        </div>
        <div className="panel">
          <div className="sc-head" style={{ marginBottom: 6 }}><Ring value={v.rules.filter((x) => x.evidence_status === 'FOUND').length} total={v.rules.length} size={54} stroke={5} color="var(--good)" /><div><h4>{T('rules')}</h4><p className="note" style={{ margin: 0 }}>{t('con.rules_found')}</p></div></div>
          <div className="pills">{v.rules.map((x) => <span key={x.id} className={`pill ${x.evidence_status === 'FOUND' ? 'ok' : x.evidence_status === 'NONE_FOUND' ? 'bad' : ''}`} title={x.title}><b className="mono">{x.id}</b> <span dir="ltr">{x.enforcement}</span></span>)}</div>
          <details className="more"><summary>{t('con.quotes')}</summary>
          <ul className="checks" dir="ltr" lang="en">{v.rules.map((r) => <li key={r.id}><b className="mono">{r.id}</b> {r.title} <span className="tag">{r.enforcement}</span> <span className="tag">{r.source_type}</span> <Tag kind={r.evidence_status === 'FOUND' ? 'good' : r.evidence_status === 'NONE_FOUND' ? 'critical' : ''}>{r.evidence_status}</Tag>
            {r.quote && <div className="quote">“{r.quote.quote}” <span className="note">— {r.quote.title}, p.{r.quote.page}</span></div>}</li>)}</ul></details>
          <div className="livehead" style={{ marginTop: 12, flexWrap: 'wrap' }}>
            <label className="note">{T('cap')} <input className="seed" type="number" min="2" max="100" placeholder={bc.cap_w} value={cap ?? ''} onChange={(e) => setCap(e.target.value || null)} /></label>
            <label className="note">{T('exemption')} <select className="filter-select" style={{ width: 'auto' }} value={ex} onChange={(e) => setEx(e.target.value)}><option value="">({tr(p.operating_constraints.emergency_exemption)})</option>{['never', 'human_approval', 'automatic'].map((m) => <option key={m} value={m}>{tr(m)}</option>)}</select></label>
            <button className="cue" style={{ margin: 0 }} disabled={!up || busy} onClick={run}>{busy ? T('running') : T('run_live')}</button>
          </div>
          {up === false && <p className="note">{T('api_off')}</p>}
          {res?.kpis && <><KpiTable r={res} T={T} /><p className="note">exempted slots {res.coordination.exempted_slots} · conflicts {JSON.stringify(res.coordination.conflicts_by_type)} · {T('live')}</p></>}
          {res?.error && <p className="note" style={{ color: 'var(--critical)' }}>{JSON.stringify(res.error)}</p>}
        </div>
      </div>
    </>
  );
}

function Standards({ gov, T, t }) {
  const s = gov.standards; const r = gov.readiness;
  return (
    <div dir="ltr" lang="en">
      <div className="grid g2" style={{ marginTop: 20 }}>
        <div className="panel"><h4>{t('con.s_h', { n: s.entries.length })}</h4><p className="sub">{t('con.s_sub')}</p><StatusBar entries={s.entries} /></div>
        <div className="panel"><h4>{r.framework.title}</h4><p className="sub">{T('maturity_scale')}: 1 → 5</p><Maturity factors={r.factors} /></div>
      </div>
      <details className="more"><summary>{t('con.s_table')}</summary>
      <div className="tablewrap"><table className="ops">
        <thead><tr><th>{T('standard')}</th><th>{T('alignment')}</th><th>OrbitFlow</th><th>{T('gap')}</th><th>{T('next_step')}</th></tr></thead>
        <tbody>{s.entries.map((e) => <tr key={e.id}><td><b>{e.standard}</b><div className="note">{e.organization} · {e.version}{e.version_verified ? '' : ' (edition unverified)'}{e.in_knowledge_base ? ' · in corpus' : ''}</div><div className="note">{e.title}</div></td>
          <td><span className={`tag ${STATUS_TAG[e.status]}`}>{e.status.replaceAll('_', ' ')}</span></td><td className="note">{e.requirement}<br />{e.implementation_evidence.map((p) => <code key={p} style={{ display: 'block' }}>{p}</code>)}</td><td className="note">{e.not_implemented}</td><td className="note">{e.next_step}</td></tr>)}</tbody>
      </table></div></details>
      <details className="more"><summary>{t('con.m_table')}</summary>
      <p className="note">{T('maturity_scale')}: {Object.entries(r.maturity_scale).map(([k, v]) => `${k} ${v}`).join(' · ')}</p>
      <div className="tablewrap"><table className="ops">
        <thead><tr><th>{T('factor')}</th><th>{T('maturity')}</th><th>{T('evidence')}</th><th>{T('gap')}</th></tr></thead>
        <tbody>{r.factors.map((f) => <tr key={f.factor}><td><b>{f.factor}</b>{f.framework_statement && <div className="quote">“{f.framework_statement.quote}” <span className="note">p.{f.framework_statement.page}</span></div>}</td>
          <td className="mono">{f.maturity}/5<div className="note">{r.maturity_scale[f.maturity]}</div></td><td className="note">{f.justification}<br />{f.evidence.map((p) => <code key={p} style={{ display: 'block' }}>{p}</code>)}</td><td className="note">{f.gap}</td></tr>)}</tbody>
      </table></div></details>
      <details className="more"><summary>Requirements alignment: profile rules × enforcement × evidence × standards</summary>
        <div className="tablewrap"><table className="ops"><thead><tr><th>profile</th><th>rule</th><th>enforcement</th><th>evidence</th><th>standards</th></tr></thead>
          <tbody>{gov.requirements_alignment.map((a) => <tr key={a.profile + a.rule}><td className="mono">{a.profile}</td><td>{a.title}</td><td>{a.enforcement} · {a.enforced_by}</td><td>{a.evidence_status}</td><td>{a.standards.join(', ') || '—'}</td></tr>)}</tbody></table></div>
      </details>
    </div>
  );
}

function Validation({ suite, gov, T, scen, t }) {
  const sm = suite.summary; const tests = gov.tests.reduce((a, b) => a + b.tests, 0);
  return (
    <>
      <div className="valrings" style={{ marginTop: 20 }}>
        <div className="panel vr"><Ring value={sm.passed} total={sm.scenarios} size={92} stroke={8} /><span>{t('con.v_scen')}</span></div>
        <div className="panel vr"><Ring value={sm.checks_passed} total={sm.checks} size={92} stroke={8} /><span>{t('con.v_checks')}</span></div>
        <div className="panel vr"><b className="mono">{tests}</b><span>{t('con.v_tests', { n: gov.tests.length })}</span></div>
        <div className="panel vr"><Ring value={gov.knowledge.evidence_eligible} total={gov.knowledge.documents} size={92} stroke={8} color="var(--bridge)" /><span>{t('con.v_docs')}</span></div>
      </div>
      <div className="grid g2" style={{ marginTop: 12 }}>
        <div className="panel"><h4>{T('test_suite')}</h4><p className="sub">{t('con.v_tests_sub')}</p>
          <HBars rows={[...gov.tests].sort((a, b) => b.tests - a.tests).map((x) => ({ k: x.file.replace(/^tests\//, '').replace(/\.py$/, ''), v: x.tests, title: x.about }))} /></div>
        <div className="panel"><h4>{T('tab_scenarios')}</h4><p className="sub">{t('con.v_time')}</p>
          <HBars color="var(--bridge)" rows={suite.scenarios.map((x) => ({ k: x.id.split('_')[0], v: +Number(x.wall_s).toFixed(1), title: scen(x.id, x.title) }))} /></div>
      </div>
      <details className="more"><summary>{t('con.v_details')}</summary>
        <div className="grid g2" style={{ marginTop: 8 }}>
          <div className="panel"><div className="tablewrap"><table className="ops"><tbody>{suite.scenarios.map((s) => <tr key={s.id}><td>{scen(s.id, s.title)}</td><td><Tag ok={s.passed}>{s.checks.filter((c) => c.passed).length}/{s.checks.length}</Tag></td><td className="mono note">{s.wall_s}s</td></tr>)}</tbody></table></div>
            <p className="note">Baselines in each scenario: Reactive greedy + guard and BRIDGE + guard with agents off, on the identical trace. Checksums: <code>{JSON.stringify(suite.checksums)}</code></p></div>
          <div className="panel" dir="ltr" lang="en"><div className="tablewrap"><table className="ops"><tbody>{gov.tests.map((x) => <tr key={x.file}><td className="mono">{x.file}</td><td className="mono">{x.tests}</td><td className="note">{x.about}</td></tr>)}</tbody></table></div>
            <p className="note">Counts are read from the test sources; they show coverage, not a test run.</p></div>
        </div>
        <div className="panel" style={{ marginTop: 12 }} dir="ltr" lang="en"><h4>Knowledge catalogue</h4><div className="tablewrap"><table className="ops"><tbody>{gov.knowledge.catalog.items.map((k) => <tr key={k.path}><td className="mono">{k.path}</td><td>{k.title}</td><td><span className="tag">{k.provenance}</span></td><td className="note">{k.consumed_by.join('; ')}</td></tr>)}</tbody></table></div>
          <ul className="note">{gov.knowledge.catalog.limitations.map((l) => <li key={l}>{l}</li>)}</ul></div>
      </details>
    </>
  );
}

export default function Console({ d }) {
  const { lang, loc, ui: T, term: tr, scen, t } = useI18n();     // the page-wide language (selector in the top nav)
  const [tab, setTab] = useState('scenarios');
  return (
    <section className="ch console" id="ops"><div className="wrap">
      <div className="ophead">
        <p className="kicker">{T('kicker')}</p>
      </div>
      <h2>{T('title')}</h2>
      <p className="lede">{T('lede')}</p>
      <p className="note">{loc._meta.review !== 'source language' ? `${loc._meta.language}: ${loc._meta.review}. ` : ''}{T('content_note')}</p>
      <div className="chips tabs" role="tablist" style={{ marginTop: 24 }}>{TABS.map((k) => <button key={k} role="tab" aria-selected={tab === k} className={`chip ${tab === k ? 'on' : ''}`} onClick={() => setTab(k)}>{T(`tab_${k}`)}</button>)}</div>
      {tab === 'scenarios' && <Scenarios suite={d.scenario_suite} T={T} tr={tr} lang={lang} scen={scen} t={t} />}
      {tab === 'agents' && <Agents gov={d.governance} T={T} t={t} />}
      {tab === 'policies' && <Policies gov={d.governance} T={T} tr={tr} t={t} />}
      {tab === 'standards' && <Standards gov={d.governance} T={T} t={t} />}
      {tab === 'validation' && <Validation suite={d.scenario_suite} gov={d.governance} T={T} scen={scen} t={t} />}
    </div></section>
  );
}
