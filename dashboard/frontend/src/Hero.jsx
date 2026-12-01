import React, { useEffect, useMemo, useRef, useState } from 'react';
import Net3D, { NONE } from './Net3D.jsx';
import { HexMap, reducedMotion } from './viz.jsx';
import { useI18n } from './i18n.jsx';

// The hero tells one story in four acts, using slots recorded in the flood-relief replay:
// calm beams -> demand rises on the event cell -> a beam lights it -> the guard has checked the decision.
// Pillars here show demand (Mbps), because the story is about demand; elsewhere they show queued data.
const ACT_MS = 3600;
const DEMAND_MAX = 170;

export default function HeroScene({ replay }) {
  const { t, dir } = useI18n();
  const still = reducedMotion();
  const [act, setAct] = useState(still ? 3 : 0);
  const [visible, setVisible] = useState(true);
  const box = useRef(null);
  const ec = replay.meta.event_cell;

  const frames = useMemo(() => {
    const { lit, power } = replay.runs.OrbitFlow.series;
    let calm = 0; for (let s = 0; s < 22; s++) if (!lit[s].includes(ec)) calm = s;
    const decide = lit.findIndex((l, s) => s >= 23 && l.includes(ec));
    const at = (s, hot) => ({ lit: new Set(lit[s]), power: power[s], load: replay.demand[s], loadMax: DEMAND_MAX, emergency: hot ? new Set([ec]) : NONE, border: NONE, breach: NONE, rule: false });
    return [at(calm, false), at(decide - 1, true), at(decide, true), at(decide, true)];
  }, [replay, ec]);

  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting)); io.observe(box.current);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (still || !visible) return undefined;
    const id = setTimeout(() => setAct((a) => (a + 1) % 4), ACT_MS);
    return () => clearTimeout(id);
  }, [act, still, visible]);

  return (
    <div className="scene" ref={box}>
      <div className="scene-view">
        <Net3D cells={replay.cells} frame={frames[act]} shot={act === 0 ? 'hero' : 'heroClose'} label={t('hero.anim')} turnable={false}
          shift={(w) => (w > 1040 ? (dir === 'rtl' ? -0.2 : 0.2) : 0)}
          tag={act ? <span className={`scene-chip act${act}`} dir={dir}>{t(`chip.${act}`)}</span> : null} tagCell={act ? ec : -1}
          fallback={<div className="hero-flat"><HexMap cells={replay.cells} lit={[...frames[act].lit]} power={frames[act].power} load={frames[act].load} loadMax={DEMAND_MAX} emergency={[...frames[act].emergency]} beams /></div>} />
      </div>
      <ol className="acts">
        {[0, 1, 2, 3].map((i) => (
          <li key={i} className={i === act ? 'on' : i < act ? 'done' : ''}>
            <button onClick={() => setAct(i)} aria-current={i === act ? 'step' : undefined}><span className="mono">{String(i + 1).padStart(2, '0')}</span> {t(`act.${i}`)}<small>{t(`act.${i}.sub`)}</small></button>
          </li>
        ))}
      </ol>
    </div>
  );
}
