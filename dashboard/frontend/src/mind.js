// BRIDGE's beam-choice network and the hand-over monitor, running in the browser.
// tests/test_mind.py checks both against the Python originals (bridge/policy.py, bridge/hybrid.py).
const F = 19;   // features per cell, see build_features()

const floats = (s) => {
  const raw = atob(s); const u = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) u[i] = raw.charCodeAt(i);
  return new Float32Array(u.buffer);
};

export function loadMind(m) {
  return {
    ...m,
    layers: m.layers.map((l) => ({ w: floats(l.w), b: floats(l.b), out: l.out })),
    episodes: Object.fromEntries(Object.entries(m.episodes).map(([k, e]) => [k, { ...e, features: floats(e.features) }])),
  };
}

export const featuresAt = (m, ep, i) => m.episodes[ep].features.slice(i * m.n * F, (i + 1) * m.n * F);

function dense({ w, b, out }, x, relu) {
  const y = new Float64Array(out);
  for (let o = 0; o < out; o++) {
    let v = b[o];
    for (let i = 0; i < x.length; i++) v += w[o * x.length + i] * x[i];
    y[o] = relu && v < 0 ? 0 : v;
  }
  return y;
}

/** Score for every cell. Cells without line of sight are pushed down by 10000, as in Python. */
export function scoreCells(m, f) {
  const [p0, p1, b0, b1] = m.layers;
  const phi = Array.from({ length: m.n }, (_, c) => dense(p1, dense(p0, f.subarray(c * F, (c + 1) * F), true), true));
  const H = p1.out; const x = new Float64Array(H * 3);
  for (let h = 0; h < H; h++) {
    let sum = 0; let max = -Infinity;
    for (const p of phi) { sum += p[h]; if (p[h] > max) max = p[h]; }
    x[H + h] = sum / m.n; x[2 * H + h] = max;
  }
  return phi.map((p, c) => { x.set(p, 0); return dense(b1, dense(b0, x, true), false)[0] - 1e4 * (1 - f[c * F + 5]); });
}

/** Visible cells, best first. The first k are the network's choice. */
export function rankCells(m, f) {
  const z = scoreCells(m, f);
  const order = z.map((_, c) => c).filter((c) => f[c * F + 5] > 0).sort((a, b) => z[b] - z[a]);
  return { z, order };
}

// Each what-if changes one thing about one cell, and updates the inputs that depend on it.
const EDITS = {
  forecast: (f, o) => { f[o + 12] = f[o]; f[o + 13] = f[o]; f[o + 14] = f[o]; f[o + 15] = 0; },   // forecast = last observed demand
  queue: (f, o) => { f[o + 1] = 0; f[o + 2] = 0; f[o + 3] = 0; },                                 // both queues empty, so no waiting time
  signal: (f, o) => { f[o + 4] = Math.max(f[o + 4] - 6 / 30, -10 / 30); },                        // SNR is stored as dB / 30, floored at -10 dB
  last: (f, o) => { f[o + 10] = 0; f[o + 11] = 0; },                                              // no beam, so no power, last slot
};
export const WHAT_IFS = Object.keys(EDITS);

/** Edited copy of the features, or null when the edit would change nothing. */
export function whatIf(f, cell, kind) {
  const g = f.slice(); EDITS[kind](g, cell * F);
  return g.some((v, i) => Math.abs(v - f[i]) > 1e-6) ? g : null;
}

/**
 * The hand-over monitor over a whole episode, with total demand scaled and the signal shifted from slot `from`.
 * A full rerun, not an approximation: its inputs don't depend on which beams were chosen.
 */
export function runMonitor({ mu, sd, alpha, tau }, stats, { demand = 1, db = 0, from = 0 } = {}) {
  let s = 0; let tripped = false; const score = []; const ctrl = [];
  stats.forEach(([los, gain, logRate], i) => {
    const on = i >= from; const t = Math.min(i, mu.length - 1);
    const v = [los, gain == null ? null : gain + (on ? db : 0), on ? Math.log1p(Math.expm1(logRate) * demand) : logRate];
    const z = Math.max(...v.map((x, j) => (x == null ? 0 : Math.abs((x - mu[t][j]) / sd[t][j]))));
    s = (1 - alpha) * s + alpha * z;
    if (s > tau) tripped = true;
    score.push(s); ctrl.push(tripped ? 'rule' : 'bridge');
  });
  return { score, ctrl };
}
