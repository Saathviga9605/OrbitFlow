// Stage QA: node qa_stage.mjs <outdir> [--gpu]   (needs: python scripts/serve_stage.py --no-browser)
// Blocks every request that does not go to this computer, so a pass also shows the stage works offline.
import puppeteer from 'puppeteer-core';
const out = process.argv[2]; const gpu = process.argv.includes('--gpu');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 180000,
  args: gpu ? ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-gl=swiftshader', '--enable-webgl', '--enable-unsafe-swiftshader'] });
for (const [w, h] of [[1920, 1080], [1366, 768]]) {
  const p = await b.newPage(); const errs = []; const external = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await p.setRequestInterception(true);
  p.on('request', (q) => { const u = q.url(); if (/^(http:\/\/127\.0\.0\.1:4180|data:|blob:)/.test(u)) q.continue(); else { external.push(u); q.abort(); } });
  await p.setViewport({ width: w, height: h });
  await p.goto('http://127.0.0.1:4180/stage.html', { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('main h1', { timeout: 60000 }); await wait(5000);
  const check = async (name) => {
    await p.screenshot({ path: `${out}/${w}-${name}.png` });
    console.log(w, name, JSON.stringify(await p.evaluate(() => {
      const m = document.querySelector('main'); const r = m.getBoundingClientRect(); const k = [...m.children].map((e) => e.getBoundingClientRect());
      const c = document.querySelector('canvas');
      return { slot: document.querySelector('.slot')?.textContent, above: Math.round(r.top - Math.min(...k.map((x) => x.top))), below: Math.round(Math.max(...k.map((x) => x.bottom)) - r.bottom), fps: c.dataset.fps, q: c.dataset.quality, nogl: !!document.querySelector('.nogl') };
    })));
  };
  const until = (n) => p.waitForFunction((x) => +(document.querySelector('.slot')?.textContent.match(/\d+/)?.[0]) >= x, { timeout: 90000 }, n);
  await check('0-attract');
  await p.keyboard.press('1'); await wait(5000); await check('1-network');
  await p.keyboard.press('2'); await until(36); await p.keyboard.press('Space'); await wait(2500); await check('2-flood');
  await p.keyboard.press('3'); await until(55); await wait(3000); await check('3-rule');
  await p.evaluate(() => document.querySelectorAll('.toggle button')[1].click()); await wait(1500); await check('3b-alone');
  await until(99); await wait(800); console.log('final breach counts', await p.$$eval('.versus strong', (e) => e.map((x) => x.textContent)));
  await p.keyboard.press('4'); await until(71); await wait(3000); await check('4-trust');
  await p.keyboard.press('5'); await wait(5000); await check('5-proof');
  await p.evaluate(() => document.querySelector('.mini').click()); await wait(500); await check('6-info');
  console.log(w, 'errors', errs, 'external requests', external);
  await p.close();
}
await b.close();
