// QA for the policy council: node qa_council.mjs <outdir> [langs] [--live]   (site served by the API on 127.0.0.1:8000)
import puppeteer from 'puppeteer-core';
const out = process.argv[2]; const langs = (process.argv[3] || 'en').split(','); const live = process.argv.includes('--live');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 600000 });
for (const lang of langs) for (const [w, h] of (live ? [[1440, 900]] : [[1797, 900], [1366, 768], [390, 844]])) {
  const p = await b.newPage(); const errs = []; const outside = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('request', (r) => { if (/^http/.test(r.url()) && !r.url().startsWith('http://127.0.0.1:8000')) outside.push(r.url()); });
  await p.setViewport({ width: w, height: h });
  await p.evaluateOnNewDocument((l) => localStorage.setItem('of-lang', l), lang);
  await p.goto('http://127.0.0.1:8000/', { waitUntil: 'domcontentloaded' }); await p.waitForSelector('#ledger', { timeout: 60000 });
  await p.addStyleTag({ content: 'html{scroll-behavior:auto!important} .topnav{position:static!important}' });
  await p.evaluate(() => document.querySelectorAll('.reveal').forEach((e) => e.classList.add('in')));
  await wait(1500); await p.evaluate(() => document.querySelector('#council').scrollIntoView()); await wait(800);
  for (const [i, id] of ['cap', 'data', 'handover'].entries()) {
    await p.evaluate((k) => document.querySelectorAll('.cc-q')[k].click(), i); await wait(300);
    const s = await p.evaluate(() => ({ agents: document.querySelectorAll('.cc-agent').length, claims: document.querySelectorAll('.cc-claim').length, gaps: document.querySelectorAll('.cc-gaps li').length, feed: document.querySelectorAll('.cc-feed li').length, who: [...document.querySelectorAll('.cc-who')].map((e) => e.textContent).join(' / ') }));
    console.log(lang, w, id, JSON.stringify(s));
  }
  await p.evaluate(() => document.querySelectorAll('.cc-q')[2].click());
  await p.evaluate(() => document.querySelectorAll('#council details').forEach((d, i) => { if (i < 3) d.open = true; })); await wait(300);
  await (await p.$('#council')).screenshot({ path: `${out}/council-${lang}-${w}.png` });
  if (live) {
    await p.evaluate(() => { document.querySelector('.cc-ask').open = true; });
    await p.type('.cc-ask textarea', 'May the operator share flood-cell demand data with the emergency authority, and under what safeguards?');
    const t0 = Date.now(); await p.click('.cc-ask .cue');
    await p.waitForFunction(() => !document.querySelector('.cc-ask .cue').disabled || document.querySelector('.cc-ask .note[style]'), { timeout: 590000, polling: 2000 });
    await wait(500);
    console.log('live', Math.round((Date.now() - t0) / 1000), 's |', await p.evaluate(() => [document.querySelector('.cc-q.on')?.textContent.slice(0, 60), document.querySelectorAll('.cc-claim').length, document.querySelector('.cc-ask .note[style]')?.textContent].join(' | ')));
    await (await p.$('#council')).screenshot({ path: `${out}/council-live.png` });
  }
  const clipped = await p.evaluate(() => [...document.querySelectorAll('#council button, #council h2, #council h4, #council .stat')].filter((e) => e.clientWidth && e.scrollWidth > e.clientWidth + 1).map((e) => e.className || e.tagName));
  console.log('  overflow', await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 'nav', await p.$eval('.topnav', (e) => e.scrollWidth - e.clientWidth), 'clipped', clipped, 'errors', errs, 'outside', outside);
  await p.close();
}
await b.close();
