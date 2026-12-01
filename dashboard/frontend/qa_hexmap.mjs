// Checks that no two cells overlap on any 2D map: node qa_hexmap.mjs <outdir>   (build served on 127.0.0.1:4173)
import puppeteer from 'puppeteer-core';
const out = process.argv[2]; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--use-angle=d3d11', '--enable-gpu'] });
for (const [w, h] of [[1797, 900], [1366, 768], [390, 844]]) {
  const p = await b.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.setViewport({ width: w, height: h });
  await p.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded' }); await p.waitForSelector('#ledger', { timeout: 60000 });
  await p.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; document.querySelectorAll('.reveal').forEach((e) => e.classList.add('in')); document.querySelectorAll('.viewswitch').forEach((v) => v.querySelectorAll('button')[1].click()); });
  await wait(1500);
  console.log(w, JSON.stringify(await p.evaluate(() => [...document.querySelectorAll('svg[aria-label^="Footprint"]')].map((s) => {
    // the first polygon in each cell group is the cell itself
    const c = [...s.querySelectorAll('g > title')].map((t) => t.parentNode.querySelector('polygon').getAttribute('points').split(' ').map((q) => q.split(',').map(Number)));
    const mid = c.map((q) => [q.reduce((v, z) => v + z[0], 0) / 6, q.reduce((v, z) => v + z[1], 0) / 6]);
    const flat = Math.max(...c[0].map((z) => z[0])) - Math.min(...c[0].map((z) => z[0]));
    // pointy-top hexagons overlap when they intersect along all three edge normals (separating axis test)
    const hit = (u, v) => [0, 1, 2].every((k) => Math.abs((u[0] - v[0]) * Math.cos((k * Math.PI) / 3) + (u[1] - v[1]) * Math.sin((k * Math.PI) / 3)) < flat - 0.2);
    let overlaps = 0; mid.forEach((u, i) => mid.forEach((v, j) => { if (j > i && hit(u, v)) overlaps += 1; }));
    return { in: s.closest('section,header')?.id, cells: c.length, overlaps, widthPx: Math.round(s.getBoundingClientRect().width), hexPx: Math.round(flat * s.getScreenCTM().a) };
  }))), 'overflow', await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 'errors', errs);
  for (const sel of ['#chase .panel', '.mapstage', '.net-panel', '#game .game']) { const e = await p.$(sel); if (e) await e.screenshot({ path: `${out}/hex-${w}-${sel.replace(/\W/g, '')}.png` }); }
  await p.close();
}
await b.close();
