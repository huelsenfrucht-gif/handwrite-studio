// Runs inside the dev page: builds a demo library for the store and website photos.
window.__seed = async () => {
  const M = await import('/src/model.ts');
  const S = await import('/src/storage.ts');
  const D = await import('/src/demo.ts');
  const now = new Date('2026-12-07T15:20:00').toISOString();
  const glyphs = {};
  for (const [k, v] of Object.entries(D.demoGlyphs)) glyphs[k] = v.map(g => ({ ...g, source: 'pen' }));
  const dot = (pts, adv) => [{ source: 'pen', advance: adv, strokes: [pts.map(([x, y]) => ({ x, y, p: .5 }))] }];
  glyphs['.'] = dot([[11,75],[13,74],[15,76],[14,78],[12,78],[11,76]], 22);
  glyphs[','] = dot([[14,74],[16,76],[15,80],[12,85],[8,90]], 22);
  const profile = { id: 'lena', name: 'Lenas Handschrift', created: now, updated: now, glyphs };
  const C = M.FOLDER_COLORS;
  const folders = [['Geschichte', 1], ['Biologie', 3], ['Deutsch', 4], ['Englisch', 2], ['Mathe', 5]]
    .map(([name, c], i) => ({ id: 'f' + i, name, color: C[c % C.length], created: now, updated: now }));
  const mk = (title, text, folderId, extra = {}, settings = {}) => {
    const n = M.newNote(title);
    n.text = n.renderedText = text; n.folderId = folderId;
    n.settings = { ...n.settings, profileId: 'lena', ...settings };
    n.updated = extra.updated || now; Object.assign(n, extra); return n;
  };
  const hl = { highlightHeadings: true, highlightColor: '#ffdd33' };
  const notes = [
    mk('Die Französische Revolution', 'Die Französische Revolution\n\nUrsachen\n- Der Staat war hoch verschuldet.\n- Der dritte Stand zahlte fast alle Steuern.\n- Die Ideen der Aufklärung verbreiteten sich.\n\nVerlauf\n1789 trafen sich die Generalstände in Versailles.\nAm 14. Juli stürmten die Bürger die Bastille.\nDanach folgte die Erklärung der Menschenrechte.\n\nFolgen\nFreiheit, Gleichheit und Brüderlichkeit wurden\nzum Vorbild für viele Länder in Europa.', 'f0', { favorite: true, updated: '2026-12-07T15:20:00.000Z' }, hl),
    mk('Die Zelle', 'Die Zelle\n\nAlle Lebewesen bestehen aus Zellen.\n\n| Zellteil | Aufgabe |\n|---|---|\n| Zellkern | steuert die Zelle |\n| Zellmembran | grenzt die Zelle ab |\n| Mitochondrien | liefern Energie |\n| Chloroplasten | Fotosynthese |\n\nNur Pflanzenzellen haben eine Zellwand und Chloroplasten.', 'f1', { updated: '2026-12-07T11:05:00.000Z' }, { ...hl, highlightColor: '#8be05a' }),
    mk('Gedichtanalyse', 'Gedichtanalyse\n\nDas Gedicht besteht aus drei Strophen\nmit je vier Versen. Es reimt sich im\nKreuzreim. Das lyrische Ich beschreibt\neinen Herbsttag am Meer.', 'f2', { updated: '2026-12-06T17:40:00.000Z' }, hl),
    mk('Vocabulary Unit 3', 'Vocabulary Unit 3\n\nto explore – erkunden\nthe coast – die Küste\nbrave – mutig\nto discover – entdecken', 'f3', { updated: '2026-12-05T09:12:00.000Z' }, { ...hl, highlightColor: '#6cc6ff' }),
    mk('Lineare Funktionen', 'Lineare Funktionen\n\ny = m · x + b\nm ist die Steigung, b der y-Achsenabschnitt.\nBeispiel: y = 2x + 1', 'f4', { updated: '2026-12-04T14:30:00.000Z' }, hl),
    mk('Referat Klimawandel', 'Referat Klimawandel\n\nGliederung\n1. Was ist der Treibhauseffekt?\n2. Folgen für Europa\n3. Was wir tun können', undefined, { favorite: true, updated: '2026-12-03T16:00:00.000Z' }, hl),
    mk('Ein kleiner Anfang', 'Ein kleiner Anfang\n\nManchmal braucht eine gute Idee\nnur ein leeres Blatt Papier.\n\nPlatz für Gedanken, große Pläne\nund all die kleinen Dinge, die\nwir nicht vergessen möchten.', undefined, { updated: '2026-12-01T10:00:00.000Z' }),
  ];
  const lib = { version: 1, profiles: [profile], notes, activeId: notes[0].id, folders, defaults: { profileId: 'lena' } };
  await S.saveLibrary(lib);
  localStorage.removeItem('hs-tabs');
  localStorage.setItem('hs-tutorial-done', '1');
  localStorage.setItem('hs-tour-version', '2');
  localStorage.setItem('hs-coins', '7');
  localStorage.setItem('hs-coin-stats', JSON.stringify({ total: 12, spent: 5 }));
  localStorage.setItem('hs-levels-unlocked', '1');
  return 'ok';
};
