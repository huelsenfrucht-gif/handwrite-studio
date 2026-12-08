// SCENE=<name> node run.mjs out.png ipad scene.mjs
const clickText = async (page, text, sel = 'button, [role="button"], .gn-item, a, summary') => {
  const ok = await page.evaluate((text, sel) => {
    const el = [...document.querySelectorAll(sel)].find(e => e.offsetParent !== null && e.textContent.replace(/\s+/g, ' ').trim().includes(text));
    if (el) { el.click(); return true; } return false;
  }, text, sel);
  if (!ok) console.log('NOT FOUND:', text);
  return ok;
};
const openDoc = async (page, w, folder, doc) => {
  if (folder) { await clickText(page, folder, '.gn-folder, .gn-folder-card, button, [role="button"]'); await w(700); }
  const box = await page.evaluate(doc => { const el = [...document.querySelectorAll('.gn-item')].find(e => e.textContent.includes(doc)); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height * 0.35 }; }, doc);
  if (!box) console.log('NO DOC', doc); else { await page.mouse.click(box.x, box.y); }
  await w(2000);
};
const hideTour = async page => { await page.addStyleTag({ content: '.tour{display:none!important}' }); await page.evaluate(() => { document.documentElement.classList.remove('touring'); document.querySelectorAll('*').forEach(e => { if (e.scrollTop > 0) e.scrollTop = 0; }); }); };

export default async ({ page, w }) => {
  const s = process.env.SCENE;
  const tour = async n => {
    await page.evaluate(() => { window.Capacitor = window.Capacitor || {}; window.Capacitor.getPlatform = () => 'ios'; });
    await clickText(page, 'Hilfe'); await w(900);
    for (let i = 1; i < n; i++) { await page.evaluate(() => [...document.querySelectorAll('.tour-card button')].find(b => /Weiter/.test(b.textContent))?.click()); await w(1000); }
  };
  if (s === 'library') return;
  if (s === 'worksheetp') { await openDoc(page, w, 'Geschichte', 'Arbeitsblatt'); await page.click('.phone-side-toggle'); return w(1200); }
  if (s === 'studiotext') { await openDoc(page, w, 'Geschichte', 'Französische'); await page.click('.phone-side-toggle'); return w(1200); }
  if (s === 'widgets') { await tour(23); await clickText(page, 'Widgets ansehen'); return w(1200); }
  if (s === 'studio') return openDoc(page, w, 'Geschichte', 'Französische');
  if (s === 'worksheet') return openDoc(page, w, 'Geschichte', 'Arbeitsblatt');
  if (s === 'tables') return openDoc(page, w, 'Biologie', 'Die Zelle');
  if (s === 'export') { await openDoc(page, w, 'Geschichte', 'Französische'); await page.click('.toolbar-export'); return w(900); }
  if (s === 'coins') { await page.click('.hs-wallet'); return w(900); }
  if (s === 'profiles') { await clickText(page, 'Meine Handschrift'); return w(900); }
  if (s === 'levels') { await clickText(page, 'Meine Handschrift'); await w(900); await clickText(page, 'Stufen'); return w(1200); }
  if (s === 'newmenu') { await clickText(page, 'Neu', '.gn-new-button'); return w(600); }
  if (s === 'settings') { await clickText(page, 'Einstellungen'); return w(900); }
  if (s.startsWith('tour')) { await tour(+s.slice(4)); if (process.env.HIDE) await hideTour(page); return w(900); }
};
