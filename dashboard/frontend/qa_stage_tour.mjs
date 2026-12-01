// Runs the guided story with no input, then checks the 90 s visitor reset: node qa_stage_tour.mjs <outdir>
import puppeteer from 'puppeteer-core';
const out = process.argv[2]; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const p = await b.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
await p.setViewport({ width: 1920, height: 1080 });
await p.goto('http://127.0.0.1:4180/stage.html'); await p.waitForSelector('.primary'); await wait(4000);
await p.screenshot({ path: `${out}/tour-attract.png` });
const act = () => p.$eval('.stage', (e) => e.className.match(/act-(\w+)/)[1]);
await p.click('.primary'); const t0 = Date.now(); let cur = '';
while (Date.now() - t0 < 200000) {
  const a = await act();
  if (a !== cur) { cur = a; console.log(((Date.now() - t0) / 1000).toFixed(1), a); if (a === 'attract') break; if (a === 'proof') { await wait(6000); await p.screenshot({ path: `${out}/tour-proof.png` }); } }
  await wait(250);
}
await p.keyboard.press('2'); await wait(85000); const before = await act(); await wait(8000);
console.log('idle: at 85 s', before, '| at 93 s', await act(), '| errors', errs);
await b.close();
