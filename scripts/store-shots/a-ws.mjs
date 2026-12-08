export default async ({ page, w, fs, dir }) => {
  const img = 'data:image/png;base64,' + fs.readFileSync(dir + 'worksheet.png').toString('base64');
  console.log(await page.evaluate(async img => {
    const M = await import('/src/model.ts'), S = await import('/src/storage.ts'), W = await import('/src/worksheet.ts');
    const lib = await S.loadLibrary();
    const t = { id: 'ws', name: 'Arbeitsblatt Reichsgründung', pages: [img], created: new Date().toISOString() };
    let fields = W.readingOrder(await W.detectFields(img, 0)).flat(); if (globalThis.__dry) {}
    const answers = ['Bismarck', 'Preußen', '18. Januar 1871', '1864', 'Preußen und Österreich siegen', '1866', 'Preußen besiegt Österreich', '1870/71', 'Sieg über Frankreich', 'Wilhelm I.', 'Im Spiegelsaal von Versailles.', 'Der gemeinsame Sieg einte die deutschen Staaten.'];
    const real = fields.filter(f => f.role !== 'header');
    real.forEach((f, i) => { f.text = answers[i] || ''; });
    const n = M.newNote('Arbeitsblatt Reichsgründung', lib.defaults);
    n.folderId = 'f0'; n.updated = '2026-12-07T16:10:00.000Z';
    n.settings = { ...n.settings, profileId: 'lena', paper: 'custom', templateId: 'ws', templatePages: 1 };
    n.fields = fields;
    lib.notes = [n, ...lib.notes.filter(x => x.title !== n.title)]; lib.templates = [t]; lib.activeId = n.id;
    const bad = fields.filter(f => !(f.width >= 4 && f.height >= 4 && f.y <= 1300 && f.x <= 1000)); if (bad.length) return 'BAD ' + JSON.stringify(bad.slice(0,3)); if (!Array.isArray(fields)) return 'NOTARRAY ' + JSON.stringify(fields).slice(0,300);
    await S.saveLibrary(lib);
    return fields.map(f => (f.role || f.kind || 'line') + ':' + Math.round(f.y) + ':' + f.text).join(' | ');
  }, img));
};
