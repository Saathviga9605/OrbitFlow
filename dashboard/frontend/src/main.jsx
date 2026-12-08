import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/newsreader/400.css';
import '@fontsource/newsreader/400-italic.css';
import '@fontsource/ibm-plex-sans/400.css';
import '@fontsource/ibm-plex-sans/500.css';
import '@fontsource/ibm-plex-sans/600.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import '@fontsource/noto-sans-arabic/400.css';
import '@fontsource/noto-sans-arabic/600.css';
import '@fontsource/noto-sans-devanagari/400.css';
import '@fontsource/noto-sans-devanagari/600.css';
import '@fontsource/noto-sans-tamil/400.css';
import '@fontsource/noto-sans-tamil/600.css';
import './theme.css';
import App from './App.jsx';

const FILES = ['flood_mc', 'whatif_grid', 'flood_replay', 'kb_report', 'gaps', 'predictor_metrics', 'multirun', 'hybrid_handover', 'handover_replay', 'mind', 'council', 'ppo_summary', 'study_emergency', 'study_factorial', 'study_latency', 'study_link_sensitivity', 'study_pfd_mask', 'study_stress_test', 'study_bc_diagnostics', 'scenario_suite', 'governance', 'i18n_en', 'i18n_ar', 'i18n_hi', 'i18n_ta'];

function Root() {
  const [data, setData] = useState(null);
  const [err, setErr] = useState(null);
  useEffect(() => {
    // The single-file offline build embeds every result file in window.__OF_DATA__ (see make_offline.mjs)
    const pre = window.__OF_DATA__;
    if (pre) { setData(Object.fromEntries(FILES.map((f) => [f, pre[f]]))); return; }
    Promise.all(FILES.map((f) => fetch(`data/${f}.json`).then((r) => { if (!r.ok) throw new Error(f); return r.text(); }).then((t) => JSON.parse(t.replace(/([:[,]\s*)NaN(?=\s*[,\]}])/g, '$1null')))))
      .then((all) => setData(Object.fromEntries(FILES.map((f, i) => [f, all[i]]))))
      .catch((e) => setErr(String(e.message)));
  }, []);
  if (err) return <div style={{ padding: 48 }}><h2>Results not found ({err})</h2><p className="lede">Run <code>python scripts/run_eval.py</code>, then reload.</p></div>;
  if (!data) return <div style={{ padding: 48, fontFamily: 'monospace', color: '#868e94' }}>Loading results…</div>;
  return <App d={data} />;
}

createRoot(document.getElementById('root')).render(<Root />);
