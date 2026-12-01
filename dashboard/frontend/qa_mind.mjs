// QA for "Inside the AI's mind": node qa_mind.mjs <outdir> [langs]   (build served on 127.0.0.1:4173)
import puppeteer from 'puppeteer-core';
const out = process.argv[2]; const langs = (process.argv[3] || 'en').split(',');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--use-angle=d3d11', '--enable-gpu'] });
for (const lang of langs) for (const [w, h] of [[1797, 900], [1366, 768], [390, 844]]) {
  const p = await b.newPage(); const errs = []; const outside = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('request', (r) => { if (/^http/.test(r.url()) && !r.url().startsWith('http://127.0.0.1:4173')) outside.push(r.url()); });
  await p.setViewport({ width: w, height: h });
  await p.evaluateOnNewDocument((l) => localStorage.setItem('of-lang', l), lang);
  await p.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded' }); await p.waitForSelector('#ledger', { timeout: 60000 });
  await p.addStyleTag({ content: 'html{scroll-behavior:auto!important} .topnav{position:static!important}' });
  await p.evaluate(() => { document.querySelectorAll('.reveal').forEach((e) => e.classList.add('in')); document.querySelector('#mind').scrollIntoView(); });
  await wait(1200); await p.evaluate(() => document.querySelector('#mind').scrollIntoView()); await wait(800);
  const text = (s) => p.$eval(s, (e) => e.textContent);
  const beams = () => p.$eval('#mind svg[aria-label^="Footprint"]', (e) => e.getAttribute('aria-label'));
  const tests = () => p.$$eval('.mind-test', (l) => l.map((e) => `${e.querySelector('b')?.textContent ?? 'n/a'} [${e.classList[1]}]`).join(' | '));
  const range = (n, v) => p.evaluate((k, val) => { const e = document.querySelectorAll('#mind input[type=range]')[k]; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, val); e.dispatchEvent(new Event('input', { bubbles: true })); }, n, v);
  console.log(lang, w, await text('.mind-live'), '|', await text('.mind-slot span'), '| rows', (await p.$$('.mind-row')).length, '| default', await tests());
  await (await p.$('#mind')).screenshot({ path: `${out}/mind-${lang}-${w}.png` });
  const before = await beams();
  await p.evaluate(() => document.querySelectorAll('.mind-test')[1].click()); await wait(500);
  console.log('  empty queue changes the map:', before !== await beams());
  await (await p.$('#mind .mind-grid')).screenshot({ path: `${out}/mind-${lang}-${w}-edit.png` });
  await p.evaluate(() => document.querySelectorAll('.mind-row')[14].click()); await wait(200);
  console.log('  unpicked cell:', await tests());
  await p.evaluate(() => document.querySelectorAll('#mind .mind-bar .chip')[1].click()); await wait(300);
  console.log('  surge:', await text('.mind-slot span'), '|', await text('.mind-guard'));
  for (const [d, g] of [[115, 0], [150, 0], [100, -1]]) {
    await range(1, d); await wait(60); await range(2, g); await wait(150);
    console.log('  demand', d, 'dB', g, '->', await text('.mind-verdict'));
  }
  await (await p.$('.mind-fool')).screenshot({ path: `${out}/mind-${lang}-${w}-fool.png` });
  const clipped = await p.evaluate(() => [...document.querySelectorAll('#mind button, #mind p, #mind h2, #mind h4, #mind .mind-sens span')].filter((e) => e.clientWidth && e.scrollWidth > e.clientWidth + 1).map((e) => e.className || e.tagName));
  const nav = await p.$eval('.topnav', (e) => e.scrollWidth - e.clientWidth);
  console.log('  overflow', await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 'nav overflow', nav, 'clipped', clipped, 'errors', errs, 'outside requests', outside);
  await p.close();
}
await b.close();
