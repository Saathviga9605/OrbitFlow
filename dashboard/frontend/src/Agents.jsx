import React, { useRef, useState } from 'react';
import { useI18n } from './i18n.jsx';

// Agent architecture: the real-time multi-agent system (rule-based, every 10 ms) and the policy council
// (LLM agents, on demand), and how they connect. Permissions and fallbacks for the real-time agents come
// from agents/registry.yaml (results/governance.json); the council's from agents/council.py.

const AI_COLOR = { rl: '#b48cff', mas: 'var(--beam)', llm: '#ff9f5a', none: 'var(--ink-3)' };
const RT_TOP = [['network', 'rl', 'network'], ['policy', 'mas', 'policy'], ['safety', 'mas', 'safety']];
const RT_CHAIN = [['supervisor', 'mas', 'supervisor'], ['guard', 'none', 'guard'], ['twin', null, null]];
const CC_TOP = [['regulator', 'llm'], ['emergency', 'llm'], ['privacy', 'llm']];
const CC_CHAIN = [['quote', 'none'], ['adviser', 'llm'], ['support', 'llm'], ['people', null]];
const LLM = new Set(['regulator', 'emergency', 'privacy', 'adviser', 'support']);

function Node({ id, ai, sel, setSel }) {
  const { t } = useI18n();
  return (
    <button type="button" className={`ag-node ${sel === id ? 'on' : ''} ${id === 'people' ? 'human' : ''}`} style={ai ? { '--ag': AI_COLOR[ai] } : undefined}
      aria-pressed={sel === id} onMouseEnter={() => setSel(id)} onFocus={() => setSel(id)} onClick={() => setSel(id, true)}>
      <b>{t(`ag.${id}`)}</b>
      {ai && <span className="ag-tag">{t(`ai.${ai}.pill`)}</span>}
    </button>
  );
}

function Lane({ title, sub, top, chain, sel, setSel, cls }) {
  return (
    <div className={`ag-lane ${cls}`}>
      <h4>{title}</h4>
      <p className="ag-lane-sub">{sub}</p>
      <div className="ag-row3">{top.map(([id, ai]) => <Node key={id} id={id} ai={ai} sel={sel} setSel={setSel} />)}</div>
      <div className="ag-merge" aria-hidden="true" />
      {chain.map(([id, ai], i) => (
        <React.Fragment key={id}>
          {i > 0 && <div className="ag-down" aria-hidden="true" />}
          <Node id={id} ai={ai} sel={sel} setSel={setSel} />
        </React.Fragment>
      ))}
    </div>
  );
}

export default function AgentMap({ d }) {
  const { t } = useI18n();
  const [sel, setSel0] = useState('supervisor');
  const card = useRef(null);
  // On narrow screens the description sits below both lanes, so a tap brings it into view
  const setSel = (id, tapped) => { setSel0(id); if (tapped && window.innerWidth < 1040) requestAnimationFrame(() => card.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })); };
  const reg = d.governance?.registry || [];
  const rtId = [...RT_TOP, ...RT_CHAIN].find(([id]) => id === sel)?.[2];
  const r = rtId ? reg.find((x) => x.id === rtId) : null;
  const ai = [...RT_TOP, ...RT_CHAIN, ...CC_TOP, ...CC_CHAIN].find(([id]) => id === sel)?.[1];
  return (
    <div className="agents">
      <h3 className="ag-h">{t('ag.h')}</h3>
      <p className="ag-sub">{t('ag.sub')}</p>
      <div className="ag-grid">
        <Lane cls="rt" title={t('ag.rt_h')} sub={t('ag.rt_sub')} top={RT_TOP} chain={RT_CHAIN} sel={sel} setSel={setSel} />
        <div className="ag-link" aria-hidden="true"><span>{t('ag.link')}</span><i /></div>
        <Lane cls="cc" title={t('ag.cc_h')} sub={t('ag.cc_sub')} top={CC_TOP} chain={CC_CHAIN} sel={sel} setSel={setSel} />
      </div>
      <div className="ag-detail" ref={card} aria-live="polite" style={ai ? { '--ag': AI_COLOR[ai] } : undefined}>
        <div className="ag-detail-head">
          <h4>{t(`ag.${sel}`)}</h4>
          {ai && <span className="ag-tag">{t(`ai.${ai}.pill`)}</span>}
        </div>
        <p className="ag-does">{t(`ag.${sel}.does`)}</p>
        <dl>
          <dt>{t('ag.sees')}</dt><dd>{t(`ag.${sel}.sees`)}</dd>
          {r && <>
            <dt>{t('ag.can')}</dt><dd lang="en">{r.allowed_actions.join(' · ')}</dd>
            <dt>{t('ag.cannot')}</dt><dd lang="en">{r.prohibited_actions.join(' · ')}</dd>
            {r.fallback && <><dt>{t('ag.fails')}</dt><dd lang="en">{(r.failure_modes || []).join(' · ')} → <code>{r.fallback}</code></dd></>}
          </>}
          {LLM.has(sel) && <><dt>{t('ag.cannot')}</dt><dd>{t('ag.never_llm')}</dd></>}
        </dl>
      </div>
      <p className="note ag-hint">{t('ag.hint')}</p>
    </div>
  );
}
