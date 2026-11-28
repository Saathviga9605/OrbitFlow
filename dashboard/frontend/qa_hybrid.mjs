// QA for the hybrid handover panel: node qa_hybrid.mjs <outdir>   (preview on :4173)
import puppeteer from 'puppeteer-core';
const out = process.argv[2];
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--use-gl=swiftshader', '--enable-webgl', '--no-sandbox'], headless: 'new' });
for (const lang of ['en', 'ar', 'hi', 'ta']) for (const [name, w, h] of [['d', 1440, 900], ['m', 390, 844]]) {
  const p = await b.newPage(); const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.setViewport({ width: w, height: h });
  await p.evaluateOnNewDocument((l) => localStorage.setItem('of-lang', l), lang);
  await p.goto('http://localhost:4173/', { waitUntil: 'domcontentloaded' }); await p.waitForSelector('#ledger', { timeout: 60000 });
  await new Promise((r) => setTimeout(r, 2000));
  if (lang === 'en' || name === 'd') await p.screenshot({ path: `${out}/${lang}-${name}-hero.png` });
  await p.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; document.getElementById('evidence').scrollIntoView(); document.querySelectorAll('.reveal').forEach((e) => e.classList.add('in')); });
  await new Promise((r) => setTimeout(r, 1200));
  const panel = await p.evaluateHandle(() => [...document.querySelectorAll('#evidence .panel')].find((e) => e.querySelector('h4') && e.textContent.includes('%') && e.querySelectorAll('tbody tr').length === 9));
  if (panel.asElement()) await panel.asElement().screenshot({ path: `${out}/${lang}-${name}-handover.png` });
  const info = await p.evaluate(() => ({ overflow: document.documentElement.scrollWidth - window.innerWidth, hero: document.querySelector('.hero dd')?.textContent }));
  console.log(lang, name, JSON.stringify(info), 'panel', !!panel.asElement(), 'errors', errs);
  await p.close();
}
await b.close();
