import { describe, expect, it } from 'vitest';
import { newNote, type Profile } from '../src/model';
import { layout } from '../src/engine';

const pen = (y: number) => ({ source: 'pen' as const, advance: 30, strokes: [[{ x: 4, y }, { x: 26, y: 80 }]] });
const own: Profile = { id: 'own', name: 'Eigene', created: '', glyphs: { '6': [pen(8)], '2': [pen(10)], '3': [pen(12)], C: [pen(8)], H: [pen(8)], O: [pen(8)] } };
const bounds = (g: { strokes: { y: number }[][] }) => { const ys = g.strokes.flat().map(p => p.y); return { top: Math.min(...ys), bottom: Math.max(...ys), height: Math.max(...ys) - Math.min(...ys) }; };

describe('raised and lowered characters', () => {
  it('writes C₆H₁₂O₆ + 6 O₂ with small lowered digits and never reports them as missing', () => {
    for (const profiles of [[], [own]]) {
      const n = newNote(); n.settings.messiness = 0; n.renderedText = 'C₆H₁₂O₆ + 6 O₂';
      if (profiles.length) n.settings.profileId = 'own';
      const r = layout(n, profiles);
      expect(r.missing).toEqual([]);
      expect(r.fallback.filter(c => /[₀-₉]/.test(c))).toEqual([]);
      const six = r.glyphs.find(g => g.char === '6' && g.strokes.length)!, sub = r.glyphs.find(g => g.char === '₆')!;
      expect(sub.unsupported).toBe(false);
      expect(bounds(sub).height).toBeLessThan(bounds(six).height * .75);
      expect(bounds(sub).bottom).toBeGreaterThan(bounds(six).bottom + bounds(six).height * .12);
    }
  });
  it('uses the writer\'s own digit for a lowered digit', () => {
    const n = newNote(); n.settings.profileId = 'own'; n.settings.messiness = 0; n.renderedText = 'O₂';
    const sub = layout(n, [own]).glyphs.find(g => g.char === '₂')!;
    expect(sub.strokes[0]).toHaveLength(2); // the two-point pen stroke, not the font
    expect(sub.fallback).toBe(false);
  });
  it('raises exponents such as x² and 10⁻³ above the digits', () => {
    const n = newNote(); n.settings.messiness = 0; n.renderedText = 'x² 10⁻³';
    const r = layout(n, []);
    expect(r.missing).toEqual([]);
    const one = r.glyphs.find(g => g.char === '1')!, cube = r.glyphs.find(g => g.char === '³')!;
    const h = bounds(one).height;
    expect(bounds(cube).bottom).toBeLessThan(bounds(one).bottom - h * .35);
    expect(bounds(cube).top).toBeLessThan(bounds(one).top + h * .1);
  });
});
