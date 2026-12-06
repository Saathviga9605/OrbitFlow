// Visible words per section on first load (nothing expanded): node qa_words.mjs [url] [width]
import puppeteer from 'puppeteer-core';
const url = process.argv[2] || 'http://127.0.0.1:4173/'; const w = +(process.argv[3] || 1440);
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new' });
const p = await b.newPage(); await p.setViewport({ width: w, height: 900 });
await p.evaluateOnNewDocument(() => localStorage.setItem('of-lang', 'en'));
await p.goto(url, { waitUntil: 'domcontentloaded' }); await p.waitForSelector('#ledger', { timeout: 60000 });
await p.evaluate(() => document.querySelectorAll('.reveal').forEach((e) => e.classList.add('in')));
await new Promise((r) => setTimeout(r, 1500));
const rows = await p.evaluate(() => {
  const visible = (n) => { for (let e = n.parentElement; e; e = e.parentElement) { const s = getComputedStyle(e); if (s.display === 'none' || s.visibility === 'hidden' || (e.tagName === 'DETAILS' && !e.open && n.parentElement.closest('summary') !== e.querySelector('summary'))) return false; if (e.tagName === 'SVG' || e.tagName === 'svg') return false; } return true; };
  return [...document.querySelectorAll('header, section')].filter((s) => !s.parentElement.closest('section')).map((s) => {
    const walk = document.createTreeWalker(s, NodeFilter.SHOW_TEXT); let words = 0; let n;
    while ((n = walk.nextNode())) if (n.textContent.trim() && visible(n)) words += n.textContent.trim().split(/\s+/).length;
    return [s.id || s.className.split(' ')[0], words, Math.round(s.getBoundingClientRect().height)];
  });
});
let tot = 0; rows.forEach(([id, wds, h]) => { tot += wds; console.log(String(id).padEnd(12), String(wds).padStart(5), 'words', String(h).padStart(6), 'px tall'); });
console.log('TOTAL', tot, 'words; page height', await p.evaluate(() => document.documentElement.scrollHeight), 'px at', w, 'px wide');
await b.close();
