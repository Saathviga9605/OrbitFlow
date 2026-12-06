// Screenshots of chosen sections: node qa_shots.mjs <outdir> <lang> <width> <sel,sel,...>
import puppeteer from 'puppeteer-core';
const [out, lang = 'en', w = '1440', sels = '#top'] = process.argv.slice(2);
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--use-angle=d3d11', '--enable-gpu'] });
const p = await b.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
await p.setViewport({ width: +w, height: 900 });
await p.evaluateOnNewDocument((l) => localStorage.setItem('of-lang', l), lang);
await p.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded' }); await p.waitForSelector('#ledger', { timeout: 60000 });
await p.addStyleTag({ content: 'html{scroll-behavior:auto!important} .topnav{position:static!important}' });
await p.evaluate(() => document.querySelectorAll('.reveal').forEach((e) => e.classList.add('in')));
await new Promise((r) => setTimeout(r, 2500));
for (const s of sels.split(',')) {
  await p.evaluate((q) => document.querySelector(q).scrollIntoView(), s); await new Promise((r) => setTimeout(r, 1500));
  await (await p.$(s)).screenshot({ path: `${out}/${lang}-${w}-${s.replace(/\W/g, '')}.png` });
}
console.log(lang, w, 'overflow', await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 'nav', await p.$eval('.topnav', (e) => e.scrollWidth - e.clientWidth), 'errors', errs);
await b.close();
