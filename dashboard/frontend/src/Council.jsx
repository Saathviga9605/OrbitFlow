import React, { useState } from 'react';
import { useApi } from './fx.jsx';
import { useI18n } from './i18n.jsx';

const AGENTS = ['regulator', 'emergency', 'privacy'];
const POS = { support: 'good', support_with_conditions: 'warn', oppose: 'bad', insufficient_evidence: 'none' };

function Claim({ c }) {
  const { t } = useI18n();
  return (
    <li className="cc-claim" lang="en" dir="ltr">
      <q>{c.quote}</q>
      <span className="cc-src"><b>✓ {t('cc.verified')}</b> {c.doc}, p. {c.page}</span>
      <span className="cc-para">{t('cc.para')}: {c.text}</span>
      {c.support && c.support !== 'unchecked' && <span className={`cc-sup ${c.support}`}>{t(`cc.sup_${c.support}`)}{c.support !== 'supported' && c.support_why ? ` — ${c.support_why}` : ''}</span>}
    </li>
  );
}

function Rejected({ items }) {
  const { t } = useI18n();
  if (!items?.length) return null;
  return (
    <details className="cc-rej">
      <summary>✗ {t('cc.rejected', { n: items.length })}</summary>
      <ul lang="en" dir="ltr">{items.map((c, i) => <li key={i}><s>{c.text || c.example}</s> <small>{c.reason}</small></li>)}</ul>
    </details>
  );
}

function Trace({ tr }) {
  const { t } = useI18n();
  if (!tr) return null;
  return (
    <details className="cc-trace">
      <summary>{t('cc.trace')}</summary>
      <div lang="en" dir="ltr">
        <p><b>{tr.step}</b> · {tr.model} · {tr.latency_s} s · {tr.usage?.prompt_tokens ?? '?'} → {tr.usage?.completion_tokens ?? '?'} tokens</p>
        <p><b>{t('cc.tr_events')}</b></p>
        <ul>{tr.events_seen.map((e) => <li key={e.slot + e.text}>slot {e.slot}: {e.text}</li>)}</ul>
        <p><b>{t('cc.tr_retrieval')}</b> “{tr.retrieval.query}” ({tr.retrieval.method})</p>
        <ol>{tr.retrieval.passages.map((p) => <li key={p.id}>{p.id} · {p.doc}, p. {p.page} · score {p.score}</li>)}</ol>
        <p><b>{t('cc.tr_rationale')}</b> {tr.stated_rationale || '—'}</p>
        {tr.model_reasoning_text && <details><summary>{t('cc.tr_reasoning')}</summary><pre>{tr.model_reasoning_text}</pre></details>}
        <p><b>{t('cc.tr_check')}</b> {tr.verification.verified} ✓ · {tr.verification.rejected} ✗</p>
      </div>
    </details>
  );
}

function AgentCard({ a }) {
  const { t } = useI18n();
  return (
    <article className="cc-agent">
      <header><h4>{t(`cc.role_${a.role}`)}</h4><span className={`cc-pos ${POS[a.position] || 'none'}`}>{t(`cc.pos_${POS[a.position] ? a.position : 'insufficient_evidence'}`)}</span></header>
      <p className="cc-saw">{t('cc.saw', { s: a.trace.events_seen.map((e) => e.slot).join(', ') })}</p>
      <p className="cc-text" lang="en" dir="ltr">{a.assessment}</p>
      {a.conditions?.length > 0 && <><h5>{t('cc.conditions')}</h5><ul className="cc-list" lang="en" dir="ltr">{a.conditions.map((c) => <li key={c}>{c}</li>)}</ul></>}
      <h5>{t('cc.evidence', { n: a.claims.length })}</h5>
      {a.claims.length ? <ul className="cc-claims">{a.claims.map((c) => <Claim key={c.chunk_id + c.quote} c={c} />)}</ul> : <p className="note">{t('cc.no_evidence')}</p>}
      <Rejected items={a.rejected} />
      <Trace tr={a.trace} />
    </article>
  );
}

function Result({ r, events }) {
  const { t } = useI18n();
  const A = r.adviser;
  return (<>
    <div className="cc-feed">
      <h4>{t('cc.feed_h', { s: r.slot })}</h4><p className="sub">{t('cc.feed_sub')}</p>
      <ol>
        {events.filter((e) => e.slot <= r.slot).map((e) => {
          const who = AGENTS.filter((k) => r.agents.find((a) => a.role === k)?.trace.events_seen.some((x) => x.slot === e.slot && x.text === e.text));
          return (
            <li key={e.slot + e.text}><span className="mono">{e.slot}</span><span lang="en" dir="ltr">{e.text}</span>
              <span className="cc-who">{who.length === AGENTS.length ? t('cc.everyone') : who.length ? who.map((k) => t(`cc.short_${k}`)).join(' · ') : t('cc.adviser_only')}</span></li>
          );
        })}
      </ol>
    </div>
    <h3 className="cc-round">{t('cc.round1')}</h3>
    <div className="cc-agents">{r.agents.map((a) => <AgentCard key={a.role} a={a} />)}</div>
    {r.failed?.map((f) => <p key={f.role} className="note">{t('cc.agent_failed', { a: t(`cc.role_${f.role}`) })}</p>)}
    <h3 className="cc-round">{t('cc.round2')}</h3>
    {A.error ? <p className="insight" style={{ borderColor: 'var(--warning)' }}>{t('cc.adviser_failed')}</p> : (
      <div className="cc-adviser">
        <div className="cc-rec">
          <div className="cc-badges"><span className={`cc-pos ${A.human_review ? 'warn' : 'good'}`}>{t(A.human_review ? 'cc.human_yes' : 'cc.human_no')}</span><span className="cc-pos none">{t('cc.confidence', { c: A.confidence })}</span></div>
          <p className="cc-big" lang="en" dir="ltr">{A.recommendation}</p>
          <p lang="en" dir="ltr"><b>{t('cc.owner')}</b> {A.decision_owner}</p>
          {A.conflicts?.length > 0 && <><h5>{t('cc.conflicts')}</h5><ul className="cc-list" lang="en" dir="ltr">{A.conflicts.map((c) => <li key={c.issue}><b>{(c.between || []).join(' ↔ ')}:</b> {c.issue}</li>)}</ul></>}
          {A.agreements?.length > 0 && <><h5>{t('cc.agreements')}</h5><ul className="cc-list" lang="en" dir="ltr">{A.agreements.map((c) => <li key={c}>{c}</li>)}</ul></>}
        </div>
        <div>
          <h5>{t('cc.gaps')}</h5><p className="note" style={{ marginTop: 0 }}>{t('cc.gaps_note')}</p>
          <ul className="cc-gaps">{(A.gaps || []).map((g) => <li key={g.title}><span className="cc-type">{t(`cc.gap_${g.type}`) === `cc.gap_${g.type}` ? g.type : t(`cc.gap_${g.type}`)}</span><b lang="en" dir="ltr">{g.title}</b><span lang="en" dir="ltr">{g.why_it_matters}</span>{g.kb_check && <span className={`cc-kb ${g.kb_check.status}`}>{t(`cc.kb_${g.kb_check.status}`)}{g.kb_check.quote && <q lang="en" dir="ltr"> {g.kb_check.quote} ({g.kb_check.doc}, p. {g.kb_check.page})</q>}</span>}</li>)}</ul>
          <h5>{t('cc.examples', { n: A.global_examples.length })}</h5>
          <ul className="cc-claims">{A.global_examples.map((c) => <Claim key={c.chunk_id + c.quote} c={c} />)}</ul>
          {A.claims.length > 0 && <details className="cc-rej"><summary>{t('cc.more_evidence', { n: A.claims.length })}</summary><ul className="cc-claims">{A.claims.map((c) => <Claim key={c.chunk_id + c.quote} c={c} />)}</ul></details>}
          <Rejected items={A.rejected} />
          <Trace tr={A.trace} />
        </div>
      </div>
    )}
  </>);
}

function Summary({ r }) {
  const { t } = useI18n();
  const A = r.adviser;
  const lead = (s) => (s || '').split(/(?<=[.!?])\s+/).slice(0, 2).join(' ');
  return (
    <div className="cc-sum">
      <div className="cc-sum-agents">
        {r.agents.map((a) => (
          <div key={a.role} className="cc-mini">
            <b>{t(`cc.role_${a.role}`)}</b>
            <span className={`cc-pos ${POS[a.position] || 'none'}`}>{t(`cc.pos_${POS[a.position] ? a.position : 'insufficient_evidence'}`)}</span>
            <small>{t('cc.mini', { n: a.claims.length })}</small>
          </div>
        ))}
      </div>
      {A.error ? <p className="insight" style={{ borderColor: 'var(--warning)' }}>{t('cc.adviser_failed')}</p> : (
        <div className="cc-sum-rec">
          <div className="cc-badges"><b className="cc-sum-who">{t('cc.round2')}</b><span className={`cc-pos ${A.human_review ? 'warn' : 'good'}`}>{t(A.human_review ? 'cc.human_yes' : 'cc.human_no')}</span></div>
          <p className="cc-big" lang="en" dir="ltr">{lead(A.recommendation)}</p>
          {A.gaps?.length > 0 && <><h5>{t('cc.sum_gaps')}</h5><div className="cc-gapchips" lang="en" dir="ltr">{A.gaps.map((g) => <span key={g.title}>{g.title}</span>)}</div></>}
          <p className="cc-sum-foot">{t('cc.sum_foot', { v: r.verification.verified, x: r.verification.rejected, e: A.global_examples.length, s: r.seconds })}</p>
        </div>
      )}
    </div>
  );
}

export default function Council({ d }) {
  const { t } = useI18n();
  const C = d.council; const up = useApi();
  const [pick, setPick] = useState(C.presets[0].id);
  const [live, setLive] = useState(null);
  const [q, setQ] = useState('');
  const [slot, setSlot] = useState(52);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const r = pick === 'live' ? live : C.runs[pick];
  const totals = Object.values(C.runs).reduce((s, x) => ({ v: s.v + x.verification.verified, x: s.x + x.verification.rejected, p: s.p + (x.support_check?.counts ? x.support_check.counts.partial + x.support_check.counts.unsupported : 0) }), { v: 0, x: 0, p: 0 });
  const ask = () => {
    setBusy(true); setErr(null);
    fetch(`/api/council?q=${encodeURIComponent(q)}&slot=${slot}`, { method: 'POST' })
      .then((x) => (x.ok ? x.json() : x.json().then((j) => Promise.reject(new Error(j.detail || x.status)))))
      .then((j) => { setLive(j); setPick('live'); })
      .catch((e) => setErr(String(e.message)))
      .finally(() => setBusy(false));
  };
  return (
    <section className="ch" id="council"><div className="wrap">
      <p className="kicker">{t('cc.kicker')}</p>
      <h2>{t('cc.h2')}</h2>
      <p className="lede">{t('cc.lede')}</p>
      <div className="stats" style={{ marginTop: 24 }}>
        <div className="stat"><b>4</b><span>{t('cc.s_agents')}</span></div>
        <div className="stat"><b>{totals.v}</b><span>{t('cc.s_verified')}</span></div>
        <div className="stat"><b>{totals.x}</b><span>{t('cc.s_rejected')}</span></div>
        <div className="stat"><b>{totals.p}</b><span>{t('cc.s_partial')}</span></div>
        <div className="stat"><b>0</b><span>{t('cc.s_beams')}</span></div>
      </div>
      <div className="panel" style={{ marginTop: 20 }}>
        <h4>{t('cc.pick_h')}</h4>
        <div className="cc-qs">
          {C.presets.map((p) => <button key={p.id} className={`cc-q ${pick === p.id ? 'on' : ''}`} aria-pressed={pick === p.id} onClick={() => setPick(p.id)}><span className="mono">{t('ctl.slot')} {p.slot}</span><span lang="en" dir="ltr">{p.question}</span></button>)}
          {live && <button className={`cc-q ${pick === 'live' ? 'on' : ''}`} aria-pressed={pick === 'live'} onClick={() => setPick('live')}><span className="mono">{t('cc.live_tag')} · {t('ctl.slot')} {live.slot}</span><span lang="en" dir="ltr">{live.question}</span></button>}
        </div>
        <details className="cc-ask">
          <summary>{t('cc.ask_h')}</summary>
          {up ? (
            <div>
              <textarea value={q} onChange={(e) => setQ(e.target.value)} maxLength={500} rows={3} placeholder={t('cc.ask_ph')} lang="en" dir="ltr" />
              <label className="cc-slot">{t('cc.ask_slot')} <b className="mono">{slot}</b>
                <input type="range" min={0} max={99} value={slot} onChange={(e) => setSlot(+e.target.value)} /></label>
              <button className="cue" style={{ margin: 0 }} disabled={busy || q.trim().length < 10} onClick={ask}>{busy ? t('cc.asking') : t('cc.ask_go')}</button>
              <p className="note">{t('cc.ask_note')}</p>
              {err && <p className="note" style={{ color: 'var(--critical)' }} lang="en" dir="ltr">{err}</p>}
            </div>
          ) : <p className="note">{t('cc.offline')}</p>}
        </details>
      </div>
      {r && <Summary r={r} />}
      {r && <details className="cc-full"><summary>{t('cc.full')}</summary><Result r={r} events={C.events} /></details>}
      {r && <p className="note" style={{ marginTop: 16 }}>{t(pick === 'live' ? 'cc.foot_live' : 'cc.foot', { m: r.adviser?.trace?.model || r.agents[0]?.trace.model, d: (r.recorded_at || '').slice(0, 10), s: r.seconds })}</p>}
    </div></section>
  );
}
