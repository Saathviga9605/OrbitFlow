// QA for chase waffles and console tabs: node qa_ops.mjs <outdir> [langs]
import puppeteer from 'puppeteer-core';
const out = process.argv[2]; const langs = (process.argv[3] || 'en,ar,hi,ta').split(',');
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--use-gl=swiftshader', '--enable-webgl', '--no-sandbox'], headless: 'new' });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
for (const lang of langs) for (const [name, w, h] of [['d', 1440, 900], ['m', 390, 844]]) {
  const p = await b.newPage(); const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('Failed to load resource')) errs.push(m.text()); });
  await p.setViewport({ width: w, height: h });
  await p.evaluateOnNewDocument((l) => localStorage.setItem('of-lang', l), lang);
  await p.goto('http://localhost:4173/', { waitUntil: 'domcontentloaded' }); await p.waitForSelector('#ledger', { timeout: 60000 });
  await wait(1200);
  await p.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; document.querySelector('#chase .bigcompare').scrollIntoView(); document.querySelectorAll('.reveal').forEach((e) => e.classList.add('in')); });
  await wait(2500);
  await (await p.$('#chase .bigcompare')).screenshot({ path: `${out}/${lang}-${name}-waffle.png` });
  const n = await p.evaluate(() => document.querySelectorAll('#ops .tabs button').length);
  for (let i = 0; i < n; i++) {
    await p.evaluate((j) => { document.querySelectorAll('#ops .tabs button')[j].click(); document.getElementById('ops').scrollIntoView(); }, i);
    await wait(900);
    if (lang === 'en' || i === 0) await (await p.$('#ops')).screenshot({ path: `${out}/${lang}-${name}-ops${i}.png` });
  }
  const info = await p.evaluate(() => ({ overflow: document.documentElement.scrollWidth - window.innerWidth }));
  console.log(lang, name, JSON.stringify(info), 'errors', errs);
  await p.close();
}
await b.close();
