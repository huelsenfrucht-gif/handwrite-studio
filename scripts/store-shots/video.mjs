// Rundgang-Video durch die ganze App (iPad quer, Beispieldaten aus a-seed.mjs/a-ws.mjs).
// node video.mjs <out.webm>  — danach mit ffmpeg nach .mp4 wandeln (siehe README.md).
import puppeteer from 'puppeteer-core';
const out = process.argv[2] || 'rundgang.webm';
const dir = new URL('.', import.meta.url).pathname;
const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, userDataDir: dir + 'profile-ipad', args: ['--lang=de-DE', '--font-render-hinting=none', '--window-size=1376,1032'] });
const page = await browser.newPage();
await page.setViewport({ width: 1376, height: 1032, deviceScaleFactor: 2, hasTouch: false });
await page.setUserAgent('Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148');
page.on('pageerror', e => console.log('PAGEERROR', e.message));
await page.evaluateOnNewDocument(() => { localStorage.removeItem('hs-tabs'); localStorage.setItem('hs-coins', '7'); });
await page.goto('http://localhost:5173/?ads', { waitUntil: 'networkidle0' });
const w = ms => new Promise(r => setTimeout(r, ms));
await w(1500);
// A soft dot shows where the finger taps.
const STYLE = `#tapdot{position:fixed;z-index:2147483647;width:34px;height:34px;margin:-17px 0 0 -17px;border-radius:50%;background:rgba(34,32,31,.18);border:2px solid rgba(34,32,31,.35);pointer-events:none;transition:left .45s ease,top .45s ease,transform .15s ease;left:688px;top:1200px}#tapdot.down{transform:scale(.7);background:rgba(34,32,31,.3)} .coverage-warning,.ex-warn{display:none!important}`;
// Also after a reload: style and dot are put back.
const ensureDot = () => page.evaluate(css => { if (!document.getElementById('tapdot')) { const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st); const d = document.createElement('div'); d.id = 'tapdot'; document.body.appendChild(d); } }, STYLE).catch(() => undefined);
await ensureDot();
const moveTo = async (x, y) => { await ensureDot(); await page.evaluate((x, y) => { const d = document.getElementById('tapdot'); d.style.left = x + 'px'; d.style.top = y + 'px'; }, x, y); await w(520); };
const press = async () => { await page.evaluate(() => document.getElementById('tapdot')?.classList.add('down')); await w(130); await page.evaluate(() => document.getElementById('tapdot')?.classList.remove('down')); };
/** Finds a visible element (CSS selector, or text inside `sel`), moves the dot there and clicks it. */
const tap = async (what, sel = 'button, [role="button"], [role="menuitem"], [role="tab"], a, summary, .gn-item, label', pause = 1400) => {
  const box = await page.evaluate((what, sel) => {
    const vis = e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
    let el = null;
    try { el = [...document.querySelectorAll(what)].find(vis); } catch { /* not a selector */ }
    if (!el) el = [...document.querySelectorAll(sel)].filter(vis).find(e => e.textContent.replace(/\s+/g, ' ').trim().includes(what) || e.getAttribute('aria-label') === what);
    if (!el) return null;
    el.scrollIntoView({ block: 'nearest' });
    const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }, what, sel);
  if (!box) { console.log('NICHT GEFUNDEN:', what); return false; }
  await moveTo(box.x, box.y); await press(); await page.mouse.click(box.x, box.y); await w(pause); return true;
};
const type = async (text, delay = 45) => { await page.keyboard.type(text, { delay }); };
const scroll = async (sel, dy, pause = 1300) => { await page.evaluate((sel, dy) => { const el = sel ? document.querySelector(sel) : document.scrollingElement; el?.scrollBy({ top: dy, behavior: 'smooth' }); }, sel, dy); await w(pause); };
/** Scrolls the biggest scrollable area on screen. */
const scrollMain = async (dy, pause = 1400) => { await page.evaluate(dy => { const all = [...document.querySelectorAll('*')].filter(e => e.scrollHeight > e.clientHeight + 40 && /(auto|scroll)/.test(getComputedStyle(e).overflowY) && e.getBoundingClientRect().width > 300); all.sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight); all[0]?.scrollBy({ top: dy, behavior: 'smooth' }); }, dy); await w(pause); };
const esc = async (pause = 900) => { await page.keyboard.press('Escape'); await w(pause); };
const home = async () => { await tap('[aria-label="Zur Dokumentbibliothek"]', undefined, 1500); };
const openDoc = async name => { const ok = await tap(name, '.gn-item'); if (!ok) return; await w(1200); };

const recorder = await page.screencast({ path: out });
await w(1500);

// 1 Startseite, Ordner, Favoriten, Suche, Ansicht
await scrollMain(380, 1800); await scrollMain(-380, 1500);
await tap('Geschichte', '.gn-folder, nav button, button', 2200);
await tap('Biologie', '.gn-folder, nav button, button', 2000);
await tap('Favoriten', 'nav button', 1800);
await tap('Alle Dokumente', 'nav button', 1500);
await tap('Als Liste anzeigen', 'button', 2000);
await tap('Als Raster anzeigen', 'button', 1500);
await tap('[aria-label="Suchen"]', undefined, 900); await tap('input[placeholder="Suchen"]', undefined, 400); await type('Zelle', 110); await w(2200); await tap('[aria-label="Suche schließen"]', undefined, 1300);

// 2 Münzen
await tap('.hs-wallet-text', undefined, 2800); await esc(1200);

// 3 + Neu
await tap('.gn-new-button', undefined, 2200); await esc(1000);

// 4 Studio: Text in Handschrift
await tap('Geschichte', '.gn-folder, nav button, button', 1500);
await openDoc('Französische');
await w(1500);
await scrollMain(300, 1500); await scrollMain(-300, 1200);
const area = await page.$('textarea'); if (area) { const b = await area.boundingBox(); await moveTo(b.x + b.width / 2, b.y + b.height - 20); await press(); await area.click({ offset: { x: b.width / 2, y: b.height - 10 } }); await page.keyboard.press('End'); await page.keyboard.down('Meta'); await page.keyboard.press('ArrowDown'); await page.keyboard.up('Meta'); await type('\nDie Revolution veränderte ganz Europa.'); await w(800); }
await tap('In Handschrift verwandeln', 'button', 3500);
await esc(800);
await tap('Kariert', '.paper-options button, .paper-options label', 1800); await tap('Gepunktet', '.paper-options button, .paper-options label', 1600); await tap('Liniert', '.paper-options button, .paper-options label', 1400);
const slider = await page.evaluate(() => { const r = [...document.querySelectorAll('input[type=range]')].find(e => e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().x < 500); if (!r) return null; r.scrollIntoView({ block: 'center' }); const b = r.getBoundingClientRect(); return { x: b.x, y: b.y + b.height / 2, w: b.width }; });
if (slider) { await w(600); await moveTo(slider.x + 8, slider.y); await page.mouse.move(slider.x + 8, slider.y); await page.mouse.down(); for (let i = 1; i <= 12; i++) { const x = slider.x + 8 + i * slider.w * 0.05; await page.mouse.move(x, slider.y); await page.evaluate(x => { const d = document.getElementById('tapdot'); d.style.transition = 'none'; d.style.left = x + 'px'; }, x); await w(60); } await page.mouse.up(); await page.evaluate(() => { document.getElementById('tapdot').style.transition = ''; }); await w(2200); }
await scrollMain(-2000, 800);
await tap('[aria-label="Ansicht vergrößern"]', undefined, 900); await tap('[aria-label="Ansicht vergrößern"]', undefined, 1200); await tap('[aria-label="Ansicht verkleinern"]', undefined, 700); await tap('[aria-label="Ansicht verkleinern"]', undefined, 1000);
await tap('.toolbar-export', undefined, 2800); await scrollMain(300, 1500); await esc(1200);

// 5 Tabellen und Marker, Arbeitsblatt
await home(); await tap('Biologie', '.gn-folder, nav button, button', 1400); await openDoc('Die Zelle'); await w(2200);
await home(); await tap('Geschichte', '.gn-folder, nav button, button', 1400); await openDoc('Arbeitsblatt'); await w(2500); await scrollMain(400, 1800); await scrollMain(-400, 1200);

// 6 Meine Handschrift
await home(); await tap('Meine Handschrift', 'nav button', 2200);
await tap('Stufen', 'button', 2600);
await tap('.lv-sheet .lv-next .button.primary, .lv-sheet .button.primary:not(.lv-foot .button)', undefined, 2500);
try { for (let k = 0; k < 1; k++) {
  const pad = await page.evaluate(() => { const e = document.querySelector('.hw-pad'); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  if (!pad) { console.log('KEIN SCHREIBFELD'); break; }
  // a simple loop letter, drawn like with a pencil
  const cx = pad.x + pad.w * 0.5, cy = pad.y + pad.h * 0.55, r = pad.h * 0.16;
  const pts = []; for (let i = 0; i <= 40; i++) { const a = -0.3 + i / 40 * Math.PI * 2.1; pts.push([cx + Math.cos(a) * r * 0.9, cy - Math.sin(a) * r]); }
  for (let i = 0; i <= 12; i++) pts.push([cx + r * 0.9, cy - r + i / 12 * r * 2.1]);
  await moveTo(pts[0][0], pts[0][1]); await page.evaluate(() => { document.getElementById('tapdot').style.transition = 'none'; });
  await page.mouse.move(pts[0][0], pts[0][1]); await page.mouse.down();
  for (const [x, y] of pts) { await page.mouse.move(x, y); await page.evaluate((x, y) => { const d = document.getElementById('tapdot'); d.style.left = x + 'px'; d.style.top = y + 'px'; }, x, y); await w(25); }
  await page.mouse.up(); await page.evaluate(() => { document.getElementById('tapdot').style.transition = ''; }); await w(2600);
} } catch (e) { console.log('Training:', e.message); await w(2500); await ensureDot(); }
await esc(1200); await esc(1000);

// 7 Mitschreiben (Startfenster)
await page.evaluate(() => { window.Capacitor = window.Capacitor || {}; window.Capacitor.getPlatform = () => 'ios'; });
await tap('Mitschreiben', 'nav button', 2600); await tap('Weitere Einstellungen', 'summary, button', 2200); await tap('[aria-label="Schließen"], .modal-close, .tr-close', undefined, 1200); await esc(800);

// 8 Einstellungen: alle Bereiche
await tap('Einstellungen', 'nav button, button', 1800);
await w(600); const sections = await page.evaluate(() => [...document.querySelectorAll('.st-nav button')].map(b => b.textContent.trim())); console.log('Bereiche', sections.length);
for (const s of sections) { await tap(s, '.st-nav button', 1700); }
await esc(1200);

// 9 Rundgang (Hilfe): Mitschreiben-Beispiel mit KI-Analyse, Widgets, Lehrer-Knopf
await tap('Hilfe', 'nav button, button', 1800);
for (let i = 1; i < 23; i++) {
  const next = await page.evaluate(() => { const b = [...document.querySelectorAll('.tour-card button')].find(b => /Weiter|Los|Verstanden/.test(b.textContent)); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  if (!next) { // steps that wait for a tap on the highlighted element
    const hole = await page.evaluate(() => { const h = document.querySelector('.tour-hole, .tour-spot, [data-tour-active]'); if (!h) return null; const r = h.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
    if (!hole) break; await moveTo(hole.x, hole.y); await press(); await page.mouse.click(hole.x, hole.y); await w(2000); continue;
  }
  await w(1600); await moveTo(next.x, next.y); await press(); await page.mouse.click(next.x, next.y); await w(1500);
}
await tap('Widgets ansehen', 'button', 3000);
await tap('Weiter', 'button', 2500); await tap('Weiter', 'button', 2500); await esc(1500);
await w(1500);
await recorder.stop();
await browser.close();
console.log('fertig', out);
