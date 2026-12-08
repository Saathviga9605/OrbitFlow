// Opens dist_offline/OrbitFlow_offline.html from disk with every network request blocked: node qa_offline.mjs <outdir>
import puppeteer from 'puppeteer-core';
import path from 'node:path';
const out = process.argv[2];
const file = 'file:///' + path.resolve('dist_offline/OrbitFlow_offline.html').replace(/\\/g, '/');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--use-angle=d3d11', '--enable-gpu'] });
for (const lang of ['en', 'ar']) {
  const p = await b.newPage(); const errs = []; const net = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/api\/health|ERR_FAILED|net::/.test(m.text())) errs.push(m.text().slice(0, 140)); });
  await p.setRequestInterception(true);
  p.on('request', (r) => { if (r.url().startsWith('file:') || r.url().startsWith('data:')) r.continue(); else { net.push(r.url().slice(0, 80)); r.abort(); } });
  await p.setViewport({ width: 1440, height: 900 });
  await p.evaluateOnNewDocument((l) => localStorage.setItem('of-lang', l), lang);
  const t0 = Date.now();
  await p.goto(file, { waitUntil: 'load' }); await p.waitForSelector('#ledger', { timeout: 60000 });
  console.log(lang, 'loaded in', Date.now() - t0, 'ms');
  await p.addStyleTag({ content: 'html{scroll-behavior:auto!important}' });
  const ids = await p.$$eval('header, section', (l) => l.map((e) => e.id).filter(Boolean));
  for (const id of ids) { await p.evaluate((i) => document.getElementById(i).scrollIntoView(), id); await wait(350); }
  await p.evaluate(() => document.querySelector('#top').scrollIntoView()); await wait(2500);
  const s = await p.evaluate(() => ({
    sections: document.querySelectorAll('section.ch').length, canvases: document.querySelectorAll('.net3d canvas').length,
    logos: [...document.querySelectorAll('.hero-logos img')].map((i) => i.naturalWidth),
    fontsOk: [...document.fonts].filter((f) => f.status === 'loaded').length,
    council: document.querySelectorAll('.cc-mini').length, mind: document.querySelectorAll('.mind-row').length,
    title: document.querySelector('h1')?.innerText.replace(/\n/g, ' / '),
  }));
  console.log(' ', JSON.stringify(s));
  console.log('  blocked network requests:', net.length ? net : 'none', '| errors:', errs.length ? errs : 'none');
  await p.screenshot({ path: `${out}/offline-${lang}.png` });
  await p.close();
}
await b.close();
