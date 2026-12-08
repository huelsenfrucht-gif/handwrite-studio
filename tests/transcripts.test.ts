import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { docLecture, dropTranscript, lectureDoc, plainText, transcriptNoteId, upsertTranscript, type Lecture } from '../src/lecture';
import { DOT_COLOR, dotsPath, initialLibrary, paperDots, PAGE } from '../src/model';
import { validateLibrary } from '../src/storage';
import { makeSVG } from '../src/export';

const lesson = (over: Partial<Lecture> = {}): Lecture => ({
  state: 'stopped', id: 'lesson-1796640000', startedAt: new Date(2026, 11, 7, 8, 0).getTime(), duration: 2700, markers: [12], hasAudio: true, audioMB: 3,
  passages: [{ start: 2, end: 8, text: 'Heute geht es um die Fotosynthese.' }, { start: 9, end: 15, text: 'Pflanzen brauchen Licht.' }], ...over,
});

describe('transcripts in „Dokumente“', () => {
  it('keeps text, marks, topic and analysis, but nothing about the sound', () => {
    const d = lectureDoc(lesson({ topic: 'Fotosynthese', analysis: '## Zusammenfassung\nText', analysisTopic: 'Fotosynthese', volatile: 'und dann' }));
    expect(d).toMatchObject({ id: 'lesson-1796640000', topic: 'Fotosynthese', analysis: '## Zusammenfassung\nText', markers: [12] });
    expect(d).not.toHaveProperty('hasAudio'); expect(d).not.toHaveProperty('audioMB'); expect(d).not.toHaveProperty('volatile');
    expect(docLecture(d)).toMatchObject({ state: 'stopped', hasAudio: false, passages: d.passages });
  });
  it('adds a transcript once and updates the same document later', () => {
    const lib = initialLibrary();
    const a = upsertTranscript(lib, lesson());
    expect(a.notes[0].id).toBe(transcriptNoteId('lesson-1796640000'));
    expect(a.notes[0].title).toMatch(/^Transkript /);
    expect(a.notes[0].text).toContain('Pflanzen brauchen Licht.');
    expect(upsertTranscript(a, lesson())).toBe(a); // nothing changed: same library object, no needless save
    const b = upsertTranscript(a, lesson({ topic: 'Fotosynthese', analysis: 'Neu' }));
    expect(b.notes.filter(n => n.lecture)).toHaveLength(1);
    expect(b.notes[0].title).toBe('Fotosynthese'); // the automatic title follows the topic
    expect(b.notes[0].lecture?.analysis).toBe('Neu');
  });
  it('keeps a title chosen in the library and the folder it was put into', () => {
    const a = upsertTranscript(initialLibrary(), lesson({ topic: 'Fotosynthese' }));
    const renamed = { ...a, notes: a.notes.map(n => n.lecture ? { ...n, title: 'Bio Test', folderId: 'f1' } : n) };
    const b = upsertTranscript(renamed, lesson({ topic: 'Zellatmung' }));
    expect(b.notes[0]).toMatchObject({ title: 'Bio Test', folderId: 'f1' });
  });
  it('skips empty lessons, and a deleted transcript does not come back', () => {
    const lib = initialLibrary();
    expect(upsertTranscript(lib, lesson({ passages: [] }))).toBe(lib);
    const gone = dropTranscript(upsertTranscript(lib, lesson()), 'lesson-1796640000');
    expect(gone.notes.some(n => n.lecture)).toBe(false);
    expect(gone.notes.length).toBeGreaterThan(0);
    expect(upsertTranscript(gone, lesson())).toBe(gone);
  });
  it('survives saving and loading (backup check)', () => {
    const lib = upsertTranscript(initialLibrary(), lesson({ topic: 'Fotosynthese', analysis: 'Analyse', subject: 'biology' }));
    expect(validateLibrary(JSON.parse(JSON.stringify(lib)))).toEqual(lib);
    const bad = structuredClone(lib); bad.notes[0].lecture!.passages[0].start = -5;
    expect(() => validateLibrary(bad)).toThrow();
  });
  it('copies the text so far, including what is still being recognised', () => {
    expect(plainText(lesson({ volatile: 'licht ist wichtig' }))).toBe('Heute geht es um die Fotosynthese. Pflanzen brauchen Licht.\n\nLicht ist wichtig');
  });
  it('never deletes a transcript when exporting or using it, only on „Löschen“', () => {
    const ui = readFileSync('src/LectureSheet.tsx', 'utf8');
    const toDocument = ui.slice(ui.indexOf('const toDocument'), ui.indexOf('const discard'));
    expect(toDocument.length).toBeGreaterThan(100);
    const exportText = ui.slice(ui.indexOf('const exportText'), ui.indexOf('\n', ui.indexOf('const exportText')));
    expect(toDocument).not.toMatch(/audioOnly:\s*false|onTranscriptDeleted/);
    expect(exportText).not.toMatch(/audioOnly:\s*false|onTranscriptDeleted/);
    expect(ui).toContain('Trash2');
  });
});

describe('dotted paper', () => {
  it('puts dots on the grid crossings, only for dotted paper', () => {
    expect(paperDots({ paper: 'lined' })).toEqual([]);
    const dots = paperDots({ paper: 'dotted' });
    expect(dots.length).toBeGreaterThan(500);
    expect(dots.every(d => d.x > 0 && d.x < PAGE.width && d.y > 0 && d.y < PAGE.height)).toBe(true);
    expect(dotsPath(dots.slice(0, 2))).toMatch(/^M[\d.]+ [\d.]+a/);
  });
  it('is accepted in backups and drawn in the export', () => {
    const lib = initialLibrary(); lib.notes[0].settings.paper = 'dotted';
    expect(validateLibrary(JSON.parse(JSON.stringify(lib)))).toEqual(lib);
    expect(makeSVG(lib.notes[0], [], 0)).toContain(`fill="${DOT_COLOR}"`);
  });
});
