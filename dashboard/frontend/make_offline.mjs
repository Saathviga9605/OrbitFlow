// Builds OrbitFlow as ONE self-contained HTML file that opens from disk (double-click), no server or internet needed.
//   npm run build:offline      ->  dist_offline/OrbitFlow_offline.html
// Code, styles, fonts, logos and every recorded result are embedded. Features that need the Python API
// (live simulations, live council questions, "Ask the documents") show their usual "start the API" note.
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const out = path.join(here, 'dist_offline');
execSync('npx vite build --config vite.offline.config.js', { cwd: here, stdio: 'inherit' });

let html = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
const safe = (s) => s.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');

// 1. Inline the CSS and the JS bundle
html = html.replace(/<link rel="stylesheet"[^>]*href="\.\/(assets\/[^"]+\.css)"[^>]*>/g, (_, f) => `<style>${fs.readFileSync(path.join(out, f), 'utf8')}</style>`);
let js = '';
html = html.replace(/<script type="module"[^>]*src="\.\/(assets\/[^"]+\.js)"[^>]*><\/script>/g, (_, f) => { js = fs.readFileSync(path.join(out, f), 'utf8'); return '<!--OF_APP-->'; });
if (!js) throw new Error('JS bundle not found in index.html');

// 2. Logos referenced by plain path in the JSX become data URIs
for (const name of ['ai-for-good.png', 'itu.png', 'tdra.png']) {
  const uri = 'data:image/png;base64,' + fs.readFileSync(path.join(here, 'public', 'brand', name)).toString('base64');
  js = js.split(`brand/${name}`).join(uri);
}

// 3. Every result file the app loads, parsed the same way main.jsx does (NaN -> null)
const main = fs.readFileSync(path.join(here, 'src', 'main.jsx'), 'utf8');
const files = JSON.parse(main.match(/const FILES = (\[[^\]]+\])/)[1].replace(/'/g, '"'));
const data = Object.fromEntries(files.map((f) => {
  const t = fs.readFileSync(path.join(here, 'public', 'data', `${f}.json`), 'utf8');
  return [f, JSON.parse(t.replace(/([:[,]\s*)NaN(?=\s*[,\]}])/g, '$1null'))];
}));
const dataJs = 'window.__OF_DATA__=' + JSON.stringify(data).replace(/</g, '\\u003c') + ';';

html = html.replace('<!--OF_APP-->', () => '');
// Function replacers throughout: minified code contains $& and $' sequences that a string replacement would expand
html = html.replace('</body>', () => `<script>${dataJs}</script>\n<script type="module">${safe(js)}</script>\n</body>`);
const target = path.join(out, 'OrbitFlow_offline.html');
fs.writeFileSync(target, html);
for (const f of fs.readdirSync(out)) if (f !== 'OrbitFlow_offline.html') fs.rmSync(path.join(out, f), { recursive: true, force: true });
const leftover = html.match(/(?:src|href)="\.\/assets\/[^"]+"/g);
console.log(`\n${target}\n${(fs.statSync(target).size / 1048576).toFixed(1)} MB, ${files.length} result files embedded${leftover ? `, WARNING external refs: ${leftover.join(' ')}` : ''}`);
