import React, { useEffect, useRef, useState } from 'react';
import { reducedMotion, useWidth } from './viz.jsx';
import { useI18n } from './i18n.jsx';

/** Adds .in to every revealable element once it scrolls into view. */
export function useReveal() {
  useEffect(() => {
    const els = document.querySelectorAll('.kicker, h2, .lede, .insight, .panel, .stats, .pipe, .bigcompare');
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px' });
    els.forEach((el) => { if (el.closest('#ops')) return; el.classList.add('reveal'); io.observe(el); });   // the console re-renders its panels, so they are never hidden
    return () => io.disconnect();
  }, []);
}

export function ScrollBar() {
  const ref = useRef(null);
  useEffect(() => {
    const on = () => {
      const h = document.documentElement;
      if (ref.current) ref.current.style.transform = `scaleX(${h.scrollTop / Math.max(h.scrollHeight - h.clientHeight, 1)})`;
    };
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  return <div className="scrollbar" ref={ref}><i /></div>;
}

/** Counts up to `to` the first time it becomes visible. */
export function Count({ to, format = (v) => v.toFixed(0), ms = 1300 }) {
  const ref = useRef(null);
  const [v, setV] = useState(reducedMotion() ? to : 0);
  useEffect(() => {
    if (reducedMotion()) return undefined;
    let raf;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      const t0 = performance.now();
      const tick = (now) => {
        const k = Math.min(1, (now - t0) / ms);
        setV(to * (1 - (1 - k) ** 3));
        if (k < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    });
    if (ref.current) io.observe(ref.current);
    return () => { io.disconnect(); cancelAnimationFrame(raf); };
  }, [to, ms]);
  return <span ref={ref}>{format(v)}</span>;
}

/** 100 message dots: how many arrive late. The fastest way to read the headline. */
export function Waffle({ late, label, color }) {
  const n = Math.round(late * 100);
  return (
    <div className="waffle-wrap">
      <div className="waffle" role="img" aria-label={`${label}: about ${n} of 100 late`}>
        {Array.from({ length: 100 }, (_, i) => <i key={i} className={i >= 100 - n ? 'late' : ''} style={{ transitionDelay: `${i * 9}ms`, '--c': color }} />)}
      </div>
      <div className="waffle-num"><b><Count to={late * 100} format={(v) => `${v.toFixed(2)}%`} /></b><span>{label}</span></div>
    </div>
  );
}

/** Two dots per row joined by a line: where each strategy lands, and which way the gap points. */
export function Dumbbell({ rows, unit, format, aName, bName, aColor, bColor, lowerBetter = true }) {
  const [ref, w] = useWidth();
  const [hover, setHover] = useState(null);
  const lab = Math.min(170, w * 0.36);
  const hi = Math.max(...rows.flatMap((r) => [r.a, r.b])) * 1.06;
  const X = (v) => lab + (v / hi) * (w - lab - 18);
  const rh = 30;
  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <div className="legend"><span><i style={{ background: aColor }} />{aName}</span><span><i style={{ background: bColor }} />{bName}</span></div>
      <svg width={w} height={rows.length * rh + 22} role="img" aria-label={`${aName} vs ${bName}, ${unit}`} style={{ display: 'block' }}>
        {[0, 0.5, 1].map((f) => <g key={f}><line x1={X(hi * f / 1.06)} x2={X(hi * f / 1.06)} y1={0} y2={rows.length * rh} stroke="var(--line)" /><text x={X(hi * f / 1.06)} y={rows.length * rh + 15} textAnchor="middle" fontSize="11" fill="var(--ink-3)" fontFamily="var(--mono)">{format(hi * f / 1.06)}</text></g>)}
        {rows.map((r, i) => {
          const y = i * rh + 15; const good = lowerBetter ? r.b <= r.a : r.b >= r.a;
          return (
            <g key={r.name} onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)}>
              <rect x={0} y={i * rh} width={w} height={rh} fill={hover === i ? 'var(--raised)' : 'transparent'} />
              <text x={2} y={y + 4} fontSize="13" fill="var(--ink)">{r.name}</text>
              <line className="dumb-line" x1={X(r.a)} x2={X(r.b)} y1={y} y2={y} stroke={good ? 'var(--orbit)' : 'var(--reactive)'} strokeWidth="3" style={{ animationDelay: `${i * 60}ms` }} />
              <circle className="dumb-dot" cx={X(r.a)} cy={y} r="6" fill={aColor} stroke="var(--surface)" strokeWidth="2" />
              <circle className="dumb-dot" cx={X(r.b)} cy={y} r="6" fill={bColor} stroke="var(--surface)" strokeWidth="2" />
            </g>
          );
        })}
      </svg>
      {hover != null && <div className="tip" style={{ left: lab, top: hover * rh + 58 }}>{rows[hover].name}: {aName} <b className="mono">{format(rows[hover].a)}</b>, {bName} <b className="mono">{format(rows[hover].b)}</b> {unit}</div>}
    </div>
  );
}

/** Live demand strip: one bar per cell, a tick for the forecast, glow when a beam is on it. */
export function DemandStrip({ demand, forecast, lit, emergency, max = 45 }) {
  // square-root scale so background cells stay visible next to hotspots; ticks clamped inside the bar
  const h = (v) => Math.min(96, Math.sqrt(Math.max(0, v) / max) * 100);
  return (
    <div className="strip" role="img" aria-label="Demand per area">
      {demand.map((d, i) => (
        <div key={i} className={`bar ${lit.includes(i) ? 'on' : ''} ${emergency.includes(i) ? 'em' : ''}`} title={`Area ${i}: ${d.toFixed(1)} Mbps now, ${forecast[i].toFixed(1)} forecast`}>
          <i style={{ height: `${h(d)}%` }} />
          <u style={{ bottom: `${h(forecast[i])}%` }} />
          <span>{i}</span>
        </div>
      ))}
    </div>
  );
}

/** Semi-circular dial. */
export function Dial({ value, max, label, display, color = 'var(--beam)' }) {
  const a = Math.min(1, value / max);
  const len = Math.PI * 40;
  return (
    <div className="dial">
      <svg viewBox="0 0 100 58" role="img" aria-label={`${label}: ${display}`}>
        <path d="M10 52 A40 40 0 0 1 90 52" fill="none" stroke="var(--line-strong)" strokeWidth="7" strokeLinecap="round" />
        <path d="M10 52 A40 40 0 0 1 90 52" fill="none" stroke={color} strokeWidth="7" strokeLinecap="round" strokeDasharray={`${a * len} ${len}`} style={{ transition: 'stroke-dasharray .25s' }} />
      </svg>
      <b className="mono">{display}</b><span>{label}</span>
    </div>
  );
}

/** One dot per document, grouped by category. */
export function DocMap({ docs, active = [] }) {
  const [h, setH] = useState(null);
  const box = useRef(null);
  const groups = [...new Set(docs.map((d) => d.category))];
  const { t } = useI18n();
  const NAME = { AI_Strategies: t('doc.cat.strat'), AI_Use_Cases: t('doc.cat.std'), Regulatory_Supplement: t('doc.cat.reg'), UAE_National: t('doc.cat.uae') };
  const show = (d, e) => {
    const r = e.currentTarget.getBoundingClientRect(), b = box.current.getBoundingClientRect();
    setH({ d, x: Math.min(Math.max(r.left - b.left + r.width / 2, 120), b.width - 120), y: r.top - b.top });
  };
  return (
    <div className="docmap" ref={box} style={{ position: 'relative' }} onPointerLeave={() => setH(null)}>
      {groups.map((g) => (
        <div key={g}><h5>{NAME[g] || g}</h5><div className="docs">
          {docs.filter((d) => d.category === g).map((d, i) => { const s = 8 + Math.sqrt(d.pages) * 1.5; return <i key={d.doc_id} tabIndex={0} role="button" aria-label={d.title} className={active.length ? (active.includes(d.doc_id) ? 'hit' : 'dim') : ''} style={{ width: s, height: s, animationDelay: `${i * 18}ms`, cursor: 'pointer' }} onPointerEnter={(e) => show(d, e)} onClick={(e) => show(d, e)} onFocus={(e) => show(d, e)} onBlur={() => setH(null)} />; })}
        </div></div>
      ))}
      {h && <div className="tip doctip" style={{ left: h.x, top: h.y }}><b>{h.d.title}</b><br /><span className="mono">{h.d.issuer ? `${h.d.issuer} · ` : ''}{h.d.year ? `${h.d.year} · ` : ''}{h.d.pages} {t('tbl.pages')}</span></div>}
      <p className="note" style={{ minHeight: 22, margin: '10px 0 0' }}>{h ? `${h.d.title} · ${h.d.pages} ${t('tbl.pages')}` : t('doc.hover')}</p>
    </div>
  );
}


/** Physical picture of the lab sliders: beam width follows the limit, rain follows the fade. */
export function LabScene({ cap, fade, served }) {
  const open = cap >= 100 ? 1 : Math.min(1, Math.max(0.18, cap / 40));
  const drops = Math.round(fade * 4);
  return (
    <svg className="labscene" viewBox="0 0 480 170" role="img" aria-label={`Beam at ${cap >= 100 ? 'no' : cap + ' watt'} limit in ${fade} dB of rain fade`}>
      <defs><linearGradient id="bm" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#5fe3c0" stopOpacity={0.15 + 0.6 * open} /><stop offset="1" stopColor="#5fe3c0" stopOpacity={0.02 + (0.4 * open) / (1 + fade / 6)} /></linearGradient></defs>
      <path d="M0 158 Q240 140 480 158 L480 170 L0 170 Z" fill="#1a222a" />
      <polygon points="240,28 150,150 330,150" fill="url(#bm)" style={{ transition: 'all .3s' }} />
      <line className="packets" x1="240" y1="28" x2="240" y2="150" pathLength="100" style={{ opacity: Math.max(0.25, open) }} />
      <g className="minisat"><rect x="205" y="20" width="24" height="9" fill="#3c9bdc" /><rect x="251" y="20" width="24" height="9" fill="#3c9bdc" /><rect x="232" y="15" width="16" height="18" rx="2" fill="#ece7dc" /></g>
      {Array.from({ length: drops }, (_, i) => { const x = 30 + ((i * 97) % 420); const y = 40 + ((i * 53) % 90); return <line key={i} className="rain" x1={x} x2={x - 3} y1={y} y2={y + 12} style={{ animationDelay: `${(i * 113) % 500}ms` }} />; })}
      {[0, 1, 2].map((i) => <rect key={i} x={205 + i * 28} y={146} width="14" height="8" rx="1" fill="#868e94" />)}
      <text x="12" y="20" fill="var(--ink-2)" fontSize="11" fontFamily="var(--mono)">{cap >= 100 ? 'no limit' : `${cap} W limit`} · {fade} dB rain</text>
      <text x="468" y="20" textAnchor="end" fill="var(--beam)" fontSize="13" fontFamily="var(--mono)">{served} served</text>
    </svg>
  );
}

/** A pulse travelling along the decision chain. */
export function FlowLine({ i, n }) {
  return (
    <div className="flowline" aria-hidden="true"><div className="flowtrack" /><div className="flowfill" style={{ width: `${((i + 0.5) / n) * 100}%` }} /><i style={{ left: `${((i + 0.5) / n) * 100}%` }} /></div>
  );
}

export function useApi() {
  const [up, setUp] = useState(null);
  useEffect(() => {
    let stop = false;
    fetch('/api/health').then((r) => r.json()).then((j) => { if (!stop) setUp(j.status === 'ok'); }).catch(() => { if (!stop) setUp(false); });
    return () => { stop = true; };
  }, []);
  return up;
}
