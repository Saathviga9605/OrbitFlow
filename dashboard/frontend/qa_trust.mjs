// QA for safety-net chapter, scoreboard and explorer: node qa_trust.mjs <outdir> [langs]
import puppeteer from 'puppeteer-core';
const out = process.argv[2]; const langs = (process.argv[3] || 'en,ar,hi,ta').split(',');
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--use-gl=swiftshader', '--enable-webgl', '--no-sandbox'], headless: 'new' });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
for (const lang of langs) for (const [name, w, h] of [['d', 1440, 900], ['m', 390, 844]]) {
  const p = await b.newPage(); const errs = [];
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  await p.setViewport({ width: w, height: h });
  await p.evaluateOnNewDocument((l) => localStorage.setItem('of-lang', l), lang);
  await p.goto('http://localhost:4173/', { waitUntil: 'domcontentloaded' }); await p.waitForSelector('#ledger', { timeout: 60000 });
  await wait(1500);
  await p.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; document.getElementById('trust').scrollIntoView(); document.querySelectorAll('.reveal').forEach((e) => e.classList.add('in')); });
  await wait(name === 'd' ? 6000 : 3000);
  await (await p.$('#trust')).screenshot({ path: `${out}/${lang}-${name}-trust-a.png` });
  await wait(9000);
  await (await p.$('#trust .net-panel')).screenshot({ path: `${out}/${lang}-${name}-trust-b.png` });
  await p.evaluate(() => { document.getElementById('evidence').scrollIntoView(); document.querySelectorAll('.reveal').forEach((e) => e.classList.add('in')); });
  await wait(1500);
  const board = await p.evaluateHandle(() => document.querySelector('#evidence .board')?.closest('.panel'));
  if (board.asElement()) await board.asElement().screenshot({ path: `${out}/${lang}-${name}-board.png` });
  await p.evaluate(() => [...document.querySelectorAll('.tile')][7]?.click());
  await wait(1200);
  const xp = await p.$('#xp'); if (xp) await xp.screenshot({ path: `${out}/${lang}-${name}-xp.png` });
  const info = await p.evaluate(() => ({ overflow: document.documentElement.scrollWidth - window.innerWidth, tiles: document.querySelectorAll('.tile').length, badge: document.querySelector('.net-badge')?.textContent }));
  console.log(lang, name, JSON.stringify(info), 'errors', errs);
  await p.close();
}
await b.close();
