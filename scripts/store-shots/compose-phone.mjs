// iPhone panels (1206 × 2622): headline, short text, the phone centred with a status bar.
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const dir = new URL('.', import.meta.url).pathname;
const out = process.argv[2] || dir + 'store-phone';
fs.mkdirSync(out, { recursive: true });
const icon = 'data:image/png;base64,' + fs.readFileSync('/Users/hubertus/Entwicklung/handwrite-studio/appstore/app-icon-1024.png').toString('base64');
const P = [
  ['1-handschrift', 'studio', 'Getippt.<br>Und trotzdem<br><mark>von dir</mark> geschrieben.', 'Text eintippen – die App schreibt ihn in deiner Handschrift.', '#1c2230'],
  ['2-schreiben', 'studiotext', 'Text rein,<br><mark>Handschrift</mark> raus.', 'Text, PDF oder Foto – ein Tipp, und es steht auf dem Blatt.', '#1c2230'],
  ['3-mitschreiben', 'tour11', 'Unterricht<br><mark>mitschreiben</mark>.', 'Die App hört zu und macht aus der Stunde Text.', '#f8f7f5'],
  ['4-arbeitsblatt', 'worksheetp', 'Arbeitsblätter<br><mark>direkt ausfüllen</mark>.', 'Antworten eintippen – sie stehen sauber auf den Linien.', '#1c2230'],
  ['5-bibliothek', 'library', 'Alles <mark>geordnet</mark>.<br>Fächer und Ordner.', 'Deine Dokumente bleiben auf dem Gerät. Kostenlos, ohne Konto.', '#f8f7f5'],
  ['6-muenzen', 'coins', 'Münzen sammeln,<br><mark>Werbung sparen</mark>.', 'Freiwillig eine Werbung ansehen – dafür fällt später eine weg.', '#9e9c9b'],
  ['7-export', 'export', 'Teilen als PDF<br>oder <mark>Notizbuch-Datei</mark>.', 'Mit bearbeitbaren Stiftstrichen – und alles als Sicherung.', '#35373e'],
];
const bar = dark => `<div class="sb" style="color:${dark ? '#fff' : '#111'}"><b>09:41</b><span><svg width="18" height="11" viewBox="0 0 18 11"><rect x="0" y="7" width="3" height="4" rx="1"/><rect x="5" y="5" width="3" height="6" rx="1"/><rect x="10" y="2.5" width="3" height="8.5" rx="1"/><rect x="15" y="0" width="3" height="11" rx="1"/></svg><svg width="16" height="11" viewBox="0 0 16 11"><path d="M8 2.2c2.3 0 4.4.9 6 2.4l1.2-1.3A10.3 10.3 0 0 0 8 .4C5.2.4 2.7 1.5.8 3.3L2 4.6a8.6 8.6 0 0 1 6-2.4zm0 3.5c1.3 0 2.5.5 3.5 1.3l1.2-1.3a7 7 0 0 0-9.4 0l1.2 1.3c1-.8 2.2-1.3 3.5-1.3zm0 3.4L6 11h4z"/></svg><svg width="26" height="12" viewBox="0 0 26 12"><rect x=".5" y=".5" width="22" height="11" rx="3" fill="none" stroke="currentColor" opacity=".4"/><rect x="2" y="2" width="16" height="8" rx="1.6"/><rect x="23.5" y="4" width="1.6" height="4" rx=".8" opacity=".4"/></svg></span></div>`;
const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
const page = await browser.newPage();
await page.setViewport({ width: 402, height: 874, deviceScaleFactor: 3 });
for (const [name, raw, head, sub, top] of P) {
  const shot = 'data:image/png;base64,' + fs.readFileSync(dir + 'rawp/' + raw + '.png').toString('base64');
  const dark = /^#[0-5]/.test(top);
  await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>
  body{margin:0;width:402px;height:874px;overflow:hidden;background:#f6f5f3;font-family:-apple-system,Helvetica,sans-serif;color:#22201f;position:relative}
  .brand{position:absolute;left:26px;top:26px;display:flex;align-items:center;gap:7px;font:700 13px ui-serif,"New York",Georgia,serif}
  .brand img{width:22px;height:22px;border-radius:5px}
  h1{position:absolute;left:26px;right:20px;top:58px;margin:0;font:700 30px/1.08 ui-serif,"New York",Georgia,serif}
  mark{background:linear-gradient(transparent 58%,#ffc83d 58%,#ffc83d 92%,transparent 92%);color:inherit;padding:0 2px;margin:0 -2px}
  p{position:absolute;left:26px;right:26px;margin:0;font-size:12.5px;line-height:1.4;color:#6f6863}
  .dev{position:absolute;left:50%;transform:translateX(-50%);width:270px;padding:8px;border-radius:44px;background:#1d1d1f;box-shadow:0 24px 50px -20px rgba(0,0,0,.45)}
  .scr{border-radius:36px;overflow:hidden;background:${top}}
  .sb{height:34px;display:flex;align-items:center;justify-content:space-between;padding:4px 24px 0 30px;font-size:12px}
  .sb span{display:flex;gap:4px;align-items:center}.sb svg{fill:currentColor}
  .scr img{display:block;width:100%}
  </style></head><body><div class="brand"><img src="${icon}">Handwritten</div><h1 id="h">${head}</h1><p id="p">${sub}</p><div class="dev" id="d"><div class="scr">${bar(dark)}<img src="${shot}"></div></div></body></html>`);
  await page.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.images].map(i => i.decode())); const h = document.getElementById('h').getBoundingClientRect(); const p = document.getElementById('p'); p.style.top = (h.bottom + 12) + 'px'; const pb = p.getBoundingClientRect().bottom; document.getElementById('d').style.top = (pb + 26) + 'px'; });
  await page.screenshot({ path: `${out}/${name}.png` });
}
await browser.close();
