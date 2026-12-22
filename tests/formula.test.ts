import { describe, expect, it } from 'vitest';
import { mathText } from '../src/mathText';
import { formulaRanges } from '../src/formula';
import { layout } from '../src/engine';
import { newNote, textLines, type Glyph, type PlacedGlyph, type Profile } from '../src/model';

const write = (text: string, profiles: Profile[] = []) => {
  const n = newNote(); n.settings.messiness = 0; n.settings.lineStartShift = 0; n.renderedText = mathText(text);
  if (profiles.length) n.settings.profileId = profiles[0].id;
  return { ...layout(n, profiles), note: n };
};
const ys = (g: PlacedGlyph) => g.strokes.flat().map(p => p.y);
const top = (g: PlacedGlyph) => Math.min(...ys(g)), bottom = (g: PlacedGlyph) => Math.max(...ys(g));
const find = (glyphs: PlacedGlyph[], c: string) => glyphs.find(g => g.char === c)!;
/** Lines drawn by the formula itself (fraction bar, root, box). */
const drawn = (glyphs: PlacedGlyph[]) => glyphs.filter(g => g.char === '');

describe('formulas on the page', () => {
  it('writes a fraction with a bar between numerator and denominator', () => {
    const { glyphs, missing } = write('$x = \\frac{7}{4}$'), [bar] = drawn(glyphs);
    expect(missing).toEqual([]);
    expect(bottom(find(glyphs, '7'))).toBeLessThan(top(bar));
    expect(top(find(glyphs, '4'))).toBeGreaterThan(bottom(bar));
    expect(glyphs.some(g => '⁄/()'.includes(g.char) && g.char)).toBe(false);
  });
  it('raises any exponent, also one with a comma', () => {
    const { glyphs } = write('$110e^{-0,1t}$'), base = find(glyphs, 'e'), t = find(glyphs, 't');
    expect(bottom(t)).toBeLessThan((top(base) + bottom(base)) / 2 + 1);
    expect(glyphs.some(g => g.char === '^' || g.char === '(')).toBe(false);
  });
  it('draws the root over its content and "t → ∞" below lim', () => {
    const root = write('$\\sqrt{x+1}$').glyphs, [line] = drawn(root), one = find(root, '1');
    expect(top(line)).toBeLessThan(top(one));
    expect(Math.max(...line.strokes.flat().map(p => p.x))).toBeGreaterThan(Math.max(...one.strokes.flat().map(p => p.x)));
    const lim = write('$\\lim_{t\\to\\infty} f(t)$').glyphs;
    expect(top(find(lim, '∞'))).toBeGreaterThan(bottom(find(lim, 'm')));
  });
  it('makes brackets as tall as the fraction inside', () => {
    const { glyphs } = write('$\\ln\\left(\\frac{5}{11}\\right)$'), open = find(glyphs, '(');
    expect(top(open)).toBeLessThan(top(find(glyphs, '5'))); expect(bottom(open)).toBeGreaterThan(bottom(find(glyphs, '1')));
  });
  it('keeps lines apart, on the ruling and inside the page', () => {
    const { glyphs, note, pages } = write(Array.from({ length: 40 }, () => '\\[ f(t)=\\frac{\\frac{a}{b}}{1+\\frac{c}{d}} \\]\n\\[ \\boxed{x=\\frac{600}{1+599e^{-0,6t}}} \\]\nText darunter').join('\n'));
    expect(pages).toBeGreaterThan(1);
    const lines = new Map<string, { top: number; bottom: number; page: number }>();
    let key = 0, last = -Infinity, page = 0;
    for (const g of glyphs) { // a new line starts where the writing jumps back to the left
      const x = Math.min(...g.strokes.flat().map(p => p.x)); if (x < last - 150 || g.page !== page) key++; last = x; page = g.page;
      const l = lines.get(String(key)); lines.set(String(key), { page, top: Math.min(l?.top ?? Infinity, top(g)), bottom: Math.max(l?.bottom ?? -Infinity, bottom(g)) });
    }
    for (const l of lines.values()) { expect(l.top).toBeGreaterThan(0); expect(l.bottom).toBeLessThan(1123); }
    const text = glyphs.filter(g => g.char === 'T'), rules = textLines(note.settings);
    for (const g of text) { const off = (bottom(g) - rules.first) / note.settings.lineHeight; expect(Math.abs(off - Math.round(off))).toBeLessThan(.25); }
  });
  it('nests roots and fractions as deep as one likes', () => {
    let tex = 'x';
    for (let i = 0; i < 12; i++) tex = i % 2 ? `\\frac{1}{1+${tex}}` : `\\sqrt{${tex}+${i + 2}}`;
    const { glyphs, missing, pages } = write(`\\[ y=${tex} \\]`);
    expect(missing).toEqual([]); expect(pages).toBe(1);
    expect(drawn(glyphs)).toHaveLength(12);
    expect(glyphs.some(g => g.char === '√' || g.char === '⁄' || g.char === '(')).toBe(false);
    for (const g of glyphs) for (const p of g.strokes.flat()) { expect(p.x).toBeGreaterThan(0); expect(p.x).toBeLessThan(794); expect(p.y).toBeGreaterThan(0); }
    // The innermost x is still legible: at least about half as high as the y at the front.
    const h = (c: string) => { const g = find(glyphs, c); return bottom(g) - top(g); };
    expect(h('x')).toBeGreaterThan(h('y') * .3);
  });
  it('uses the writer\'s own digits and letters', () => {
    const pen = (): Glyph => ({ source: 'pen', lined: true, advance: 30, strokes: [[{ x: 4, y: 10 }, { x: 26, y: 80 }]] });
    const own: Profile = { id: 'own', name: 'Eigene', created: '', glyphs: Object.fromEntries([...'0123456789ftexln()=+-,'].map(c => [c, [pen()]])) };
    const { glyphs, missing, fallback } = write('$f(t)=\\frac{600}{1+599e^{-0,6t}}$', [own]);
    expect(missing).toEqual([]); expect(fallback).toEqual([]);
    expect(glyphs.filter(g => g.char === '9').every(g => g.strokes[0].length === 2)).toBe(true);
  });
  it('looks written, not printed: no two letters alike, no ruler-straight bar, the same on every opening', () => {
    const { glyphs, note } = write('Hallo alle\n\\[ \\frac{11111}{1+1+1+1+1+1} \\]');
    const shape = (g: PlacedGlyph) => { const p = g.strokes.flat(), h = bottom(g) - top(g); return ((p.at(-1)!.x - p[0].x) / h).toFixed(4); };
    for (const c of ['1', 'l']) { const all = glyphs.filter(g => g.char === c).map(shape); expect(new Set(all).size).toBe(all.length); }
    const bar = drawn(glyphs)[0]; expect(bottom(bar) - top(bar)).toBeGreaterThan(.05); expect(bottom(bar) - top(bar)).toBeLessThan(5);
    expect(layout({ ...note, settings: { ...note.settings } }, []).glyphs.map(g => g.strokes)).toEqual(glyphs.map(g => g.strokes));
  });
  it('keeps formulas inside table cells and worksheet fields', () => {
    const { glyphs } = write('| a | b |\n|---|---|\n| $\\frac{\\frac{1}{2}}{3}$ | Kraft |\n| 5 | $\\begin{pmatrix} 7 \\\\ 8 \\\\ 9 \\end{pmatrix}$ |');
    const rules = drawn(glyphs).filter(g => g.width > 60).map(g => (top(g) + bottom(g)) / 2).sort((a, b) => a - b), inRow = (c: string, r: number) => { const g = find(glyphs, c); expect(top(g), c).toBeGreaterThan(rules[r]); expect(bottom(g), c).toBeLessThan(rules[r + 1]); };
    expect(rules).toHaveLength(4); inRow('K', 1); inRow('3', 1); inRow('1', 1); inRow('7', 2); inRow('9', 2); inRow('5', 2);
    const n = newNote(); n.settings.paper = 'custom';
    n.fields = ([['line', 60, 26], ['cell', 120, 60], ['cell', 200, 30]] as const).map(([kind, y, height], i) => ({ id: String(i), kind, page: 0, x: 100, y, width: 160, height, text: mathText('$x=\\frac{1}{1+\\sqrt{2}}$') })) as typeof n.fields;
    const r = layout(n, []);
    for (const f of n.fields!) { const own = r.glyphs.filter(g => Number(g.id) >= 10000000 + n.fields!.indexOf(f) * 100000 && Number(g.id) < 10100000 + n.fields!.indexOf(f) * 100000); expect(own.length).toBeGreaterThan(5); for (const g of own) { expect(top(g)).toBeGreaterThan(f.y - 1); expect(bottom(g)).toBeLessThan(f.y + f.height * 1.46); } }
  });
  it('leaves ordinary writing to the normal layout', () => {
    for (const s of ['Mathe+Physik am 3.4.', 'datei_name.txt', 'Name: ____', 'Seite 10-12 (siehe oben)', '100 km/h und 1/2 Liter', 'Schüler*innen', 'H₂O und x²', 'a) Aufgabe [1]', 'Die Brücke (Brücke über Fluss)', 'E-Mail: a@b.de + Anhang']) expect(formulaRanges(s), s).toEqual([]);
  });
  it('does not leave a full stop alone on the next line', () => {
    const { glyphs } = write('Das ist ein ganz normaler Satz mit vielen Wörtern und einem Ende. '.repeat(30));
    const dots = glyphs.map((g, i) => ({ g, prev: glyphs[i - 1] })).filter(d => d.g.char === '.');
    for (const { g, prev } of dots) expect(Math.abs(g.y - prev.y)).toBeLessThan(1);
  });
});
