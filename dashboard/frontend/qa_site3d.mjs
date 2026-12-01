// QA for the website's 3D sections: node qa_site3d.mjs <outdir> [langs] [--nogl|--reduced]
// Needs the build under test on http://127.0.0.1:4173 (npx vite preview --host 127.0.0.1 --port 4173 [--outDir dist_check])
import puppeteer from 'puppeteer-core';
const out = process.argv[2]; const langs = (process.argv[3] || 'en').split(',');
const nogl = process.argv.includes('--nogl'); const reduced = process.argv.includes('--reduced');
const sfx = nogl ? '-nogl' : reduced ? '-reduced' : '';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 180000,
  args: nogl ? ['--disable-gpu', '--disable-3d-apis'] : ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
for (const lang of langs) for (const [name, w, h] of [['d', 1440, 900], ['l', 1366, 768], ['m', 390, 844]]) {
  const p = await b.newPage(); const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/api\/|ERR_CONNECTION|502|500|404/.test(m.text())) errs.push(m.text().slice(0, 160)); });
  await p.setViewport({ width: w, height: h, hasTouch: name === 'm', isMobile: name === 'm' });
  if (reduced) await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await p.evaluateOnNewDocument((l) => localStorage.setItem('of-lang', l), lang);
  await p.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded' }); await p.waitForSelector('#ledger', { timeout: 60000 });
  await p.addStyleTag({ content: 'html{scroll-behavior:auto!important}' });
  const state = () => p.evaluate(() => ({ overflow: document.documentElement.scrollWidth - innerWidth, canvases: [...document.querySelectorAll('.net3d canvas')].map((c) => `${c.closest('section,header').id}:run=${c.dataset.running ?? '-'} fps=${c.dataset.fps ?? '-'} q=${c.dataset.quality ?? '-'}`) }));
  const shot = async (n) => { await p.screenshot({ path: `${out}/${lang}-${name}-${n}${sfx}.png` }); console.log(lang, name, n, JSON.stringify(await state())); };
  const go = async (sel) => { await p.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); window.scrollTo(0, scrollY + r.top - 70); document.querySelectorAll('.reveal').forEach((e) => e.classList.add('in')); }, sel); };
  await wait(2500);
  if (name === 'm') await go('.scene');
  if (!reduced) await p.evaluate(() => document.querySelectorAll('.acts button')[0].click());
  await wait(1800); await shot('hero0');
  await p.evaluate(() => document.querySelectorAll('.acts button')[2].click()); await wait(2500); await shot('hero2');
  await go('.mapstage'); await wait(1200);
  await p.evaluate(() => document.querySelectorAll('#mission .moments, #mission .chips')[0].querySelectorAll('button')[4].click());
  await p.evaluate(() => { const e = document.querySelector('#mission .timeline'); e.focus({ preventScroll: true }); });
  for (let i = 0; i < 5; i++) await p.keyboard.press('ArrowRight');
  await go('.mapstage'); await wait(3500); await shot('flood-of');
  await p.evaluate(() => document.querySelectorAll('.mapstage .chips button')[1].click()); await wait(2500); await shot('flood-alone');
  console.log('  cap line:', await p.$eval('.capstate', (e) => e.textContent), '| tag:', await p.$eval('.mapstage .net3d-tag', (e) => e.textContent).catch(() => 'none'));
  if (name === 'd' && !nogl) {   // real clicks on the canvas must select cells
    const r = await (await p.$('.mapstage canvas')).boundingBox(); const seen = new Set();
    for (let y = 0.4; y < 0.9; y += 0.1) for (let x = 0.35; x < 0.7; x += 0.07) {
      await p.mouse.click(r.x + r.width * x, r.y + r.height * y); await wait(40);
      seen.add(await p.$eval('.mapstage .net3d-tag small', (e) => e.textContent.match(/\d+/)[0]));
    }
    console.log('  distinct cells picked by clicking:', seen.size);
  }
  if (lang === 'en' || lang === 'ar') { await p.evaluate(() => document.querySelectorAll('.mapstage .viewswitch button')[1].click()); await wait(700); await shot('flood-2d'); }
  await go('.net-panel'); await wait(1200);
  await p.evaluate(() => { document.querySelectorAll('.net-panel .chips button')[0].click(); });
  await wait(300); await p.evaluate(() => { document.querySelectorAll('.net-panel .chips button')[1].click(); });
  if (reduced) { await wait(1500); await shot('trust-end'); } else {
    await wait(6000); await shot('trust-ai');
    await p.waitForFunction(() => document.querySelector('.net-badge.rule'), { timeout: 30000 }); await wait(2500); await shot('trust-rule');
  }
  await go('#evidence'); await wait(1500); console.log('  past the 3D sections:', JSON.stringify((await state()).canvases), 'errors', errs);
  await p.close();
}
await b.close();
