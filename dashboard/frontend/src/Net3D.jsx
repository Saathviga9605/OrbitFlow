import React, { useEffect, useRef, useState } from 'react';
import { createStage } from './net3d.js';
import { reducedMotion } from './viz.jsx';
import { useI18n } from './i18n.jsx';

export const NONE = new Set();

// Only one 3D scene draws at a time: the one with the most pixels on screen.
const views = new Map();
function report(id, area, run) {
  if (area == null) views.delete(id); else views.set(id, { area, run });
  let best = null;
  views.forEach((v, k) => { if (v.area > 0 && (best === null || v.area > views.get(best).area)) best = k; });
  views.forEach((v, k) => v.run(k === best));
}
const isLight = () => window.innerWidth < 760 || (window.matchMedia('(pointer: coarse)').matches && window.innerWidth < 1100);

/** Recorded network state in 3D. Draws only what `frame` contains; renders `fallback` if 3D is unavailable. */
export default function Net3D({ cells, frame, shot, label, shift, picked = -1, onPick, tag, tagCell, turnable = true, fallback = null, onFail }) {
  const canvas = useRef(null); const tagRef = useRef(null); const api = useRef(null);
  const props = useRef({}); props.current = { frame, shot, shift, picked, tagCell };
  const [failed, setFailed] = useState(false);

  const apply = () => {
    const s = api.current; if (!s) return; const p = props.current;
    s.setPicked(p.picked); s.setFrame(p.frame); s.setShot(p.shot);
    s.setLabels(p.tagCell >= 0 ? [{ el: tagRef.current, cell: p.tagCell }] : []);
  };

  useEffect(() => {
    if (failed) return undefined;
    const el = canvas.current; const id = {}; let area = 0;
    const run = (on) => {
      if (on && !api.current) {   // built the first time the section comes into view
        try {
          api.current = createStage(el, cells, { still: reducedMotion(), light: isLight(), shot: props.current.shot, shift: (w) => props.current.shift?.(w) ?? 0 });
          apply();
        } catch { report(id, null); setFailed(true); return; }
      }
      api.current?.setRunning(on);
    };
    const io = new IntersectionObserver(([e]) => { area = e.intersectionRect.width * e.intersectionRect.height; report(id, area, run); }, { threshold: [0, 0.1, 0.25, 0.4, 0.5, 0.6, 0.75, 0.9, 1] });
    io.observe(el);
    const lost = (e) => { e.preventDefault(); setFailed(true); };
    el.addEventListener('webglcontextlost', lost);
    return () => { io.disconnect(); el.removeEventListener('webglcontextlost', lost); report(id, null); api.current?.dispose(); api.current = null; };
  }, [cells, failed]);   // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(apply);
  const dir = document.documentElement.dir;
  useEffect(() => { api.current?.resize(); }, [dir]);

  const drag = useRef(null);
  const at = (e) => { const r = canvas.current.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const handlers = turnable ? {
    onPointerDown: (e) => { drag.current = { x: e.clientX, moved: 0 }; e.currentTarget.setPointerCapture(e.pointerId); },
    onPointerMove: (e) => {
      const d = drag.current;
      if (d && e.buttons) { const dx = e.clientX - d.x; d.x = e.clientX; d.moved += Math.abs(dx); api.current?.turn(-dx * 0.005); } else if (onPick && api.current) canvas.current.style.cursor = api.current.pick(...at(e)) >= 0 ? 'pointer' : 'grab';
    },
    onPointerUp: (e) => {
      const d = drag.current; drag.current = null;
      if (d && d.moved < 6 && onPick && api.current) { const c = api.current.pick(...at(e)); if (c >= 0) onPick(c); }
    },
    onPointerCancel: () => { drag.current = null; },
  } : {};

  useEffect(() => { if (failed) onFail?.(); }, [failed]);   // eslint-disable-line react-hooks/exhaustive-deps
  if (failed) return fallback;
  return (
    <div className="net3d" dir="ltr">
      <canvas ref={canvas} role="img" aria-label={label} className={turnable ? 'turnable' : ''} {...handlers} />
      {tag && <div ref={tagRef} className="net3d-tag" aria-hidden="true">{tag}</div>}
    </div>
  );
}

/** 3D by default, with the 2D map one click away (and used automatically if 3D is unavailable). */
export function MapView({ map2d, children, status, key3d, key2d, ...net }) {
  const { t } = useI18n();
  const [flat, setFlat] = useState(false);
  const [no3d, setNo3d] = useState(false);
  return (<>
    <div className={`mapview ${flat ? 'flat' : ''}`}>
      {flat ? <div className="map2d">{map2d}</div> : <Net3D {...net} onFail={() => setNo3d(true)} fallback={<div className="map2d">{map2d}</div>} />}
      <div className="mapview-top">{children}
        <div className="viewswitch" role="group" aria-label={t('view.aria')}>
          <button aria-pressed={!flat && !no3d} disabled={no3d} onClick={() => setFlat(false)}>3D</button>
          <button aria-pressed={flat || no3d} onClick={() => setFlat(true)}>2D</button>
        </div>
      </div>
    </div>
    {status}
    {flat || no3d ? key2d : key3d}
  </>);
}
