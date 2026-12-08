// Builds the App Store panels: headline (with a sun-yellow marker), short text, the iPad screen bleeding off the right edge.
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const dir = new URL('.', import.meta.url).pathname;
const out = process.argv[2] || dir + 'store';
fs.mkdirSync(out, { recursive: true });
const icon = 'data:image/png;base64,' + fs.readFileSync('/Users/hubertus/Entwicklung/handwrite-studio/appstore/app-icon-1024.png').toString('base64');
const P = [
  ['1-handschrift', 'studio', 'Getippt.<br>Und trotzdem<br><mark>von dir</mark> geschrieben.', 'Text eintippen – die App schreibt ihn in deiner eigenen Handschrift.'],
  ['2-mitschreiben', 'tour11', 'Unterricht<br><mark>mitschreiben</mark>.', 'Die App hört zu und macht aus dem Unterricht Text. Wichtige Stellen markierst du mit einem Tipp.'],
  ['3-ki-analyse', 'tour14', 'Aus der Stunde wird<br>dein <mark>Lernzettel</mark>.', 'Zusammenfassung, Fachbegriffe, Hausaufgaben und Termine – direkt auf dem iPad erstellt.'],
  ['4-arbeitsblatt', 'worksheet', 'Arbeitsblätter<br><mark>direkt ausfüllen</mark>.', 'Foto oder PDF laden, Antworten eintippen – sie stehen sauber auf den Linien.'],
  ['5-handschrift-lernen', 'levels', 'Deine Schrift in<br><mark>4 kurzen Stufen</mark>.', 'Nur die erste ist nötig: jeden Buchstaben einmal mit dem Stift schreiben.'],
  ['6-tabellen-marker', 'tables', 'Tabellen und Marker<br><mark>wie von Hand</mark>.', 'Überschriften farbig markiert, Tabellen ordentlich gezeichnet.'],
  ['7-widgets', 'widgets', 'Widgets und<br><mark>Lehrer-Knopf</mark>.', 'Aufnahme starten, Stelle markieren oder pausieren – direkt vom Home-Bildschirm.'],
  ['8-bibliothek', 'library', 'Alles <mark>geordnet</mark>.<br>Fächer, Ordner, Favoriten.', 'Deine Dokumente bleiben auf dem iPad. Kostenlos, ohne Konto.'],
  ['9-muenzen', 'coins', 'Münzen sammeln,<br><mark>Werbung sparen</mark>.', 'Freiwillig eine Werbung ansehen – dafür fällt später eine weg, zum Beispiel in der Schule.'],
  ['10-export', 'export', 'Teilen als PDF oder<br><mark>Notizbuch-Datei</mark>.', 'Exportieren mit bearbeitbaren Stiftstrichen – und alles als Sicherung speichern.'],
];
const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
const page = await browser.newPage();
await page.setViewport({ width: 1032, height: 1376, deviceScaleFactor: 2 });
const CENTER = new Set(['levels', 'widgets', 'coins', 'export']);
for (const [name, raw, head, sub] of P) {
  const shot = 'data:image/png;base64,' + fs.readFileSync(dir + 'raw/' + raw + '.png').toString('base64');
  await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>
  body{margin:0;width:1032px;height:1376px;overflow:hidden;background:#f6f5f3;font-family:-apple-system,"SF Pro Text",Helvetica,sans-serif;color:#22201f;position:relative}
  .brand{position:absolute;left:72px;top:64px;display:flex;align-items:center;gap:14px;font:700 26px ui-serif,"New York",Georgia,serif}
  .brand img{width:46px;height:46px;border-radius:11px}
  h1{position:absolute;left:72px;right:60px;top:138px;margin:0;font:700 74px/1.06 ui-serif,"New York",Georgia,serif;letter-spacing:-.5px}
  mark{background:linear-gradient(transparent 58%,#ffc83d 58%,#ffc83d 92%,transparent 92%);color:inherit;padding:0 4px;margin:0 -4px}
  p{position:absolute;left:72px;right:90px;margin:0;font-size:27px;line-height:1.4;color:#6f6863}
  .dev{position:absolute;left:58px;top:var(--t);width:1260px;padding:20px;border-radius:52px;background:#1d1d1f;box-shadow:0 40px 80px -30px rgba(0,0,0,.45)}
  .dev img{display:block;width:100%;border-radius:34px}
  </style></head><body><div class="brand"><img src="${icon}">Handwritten</div><h1 id="h">${head}</h1><p id="p">${sub}</p><div class="dev" id="d"><img src="${shot}"></div></body></html>`);
  await page.evaluate(async () => { await document.fonts.ready; const h = document.getElementById('h').getBoundingClientRect(); const p = document.getElementById('p'); p.style.top = (h.bottom + 26) + 'px'; const pb = p.getBoundingClientRect().bottom; document.getElementById('d').style.top = (pb + 64) + 'px'; });
  if (CENTER.has(raw)) await page.evaluate(() => { document.getElementById('d').style.left = '-114px'; });
  await page.screenshot({ path: `${out}/${name}.png` });
  console.log(name);
}
await browser.close();
