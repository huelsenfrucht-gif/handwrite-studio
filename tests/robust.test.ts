import { describe, expect, it } from 'vitest';
import { mathReadable, mathText } from '../src/mathText';
import { layout, random } from '../src/engine';
import { newNote, type Note } from '../src/model';

/** Writes `text` and checks what must hold for anything one can paste: nothing runs off the page, no broken numbers. */
const check = (text: string, settings: Partial<Note['settings']> = {}) => {
  const n = newNote(); Object.assign(n.settings, settings); n.renderedText = mathText(text);
  const r = layout(n, []), hint = JSON.stringify({ text, out: n.renderedText, settings });
  for (const g of r.glyphs) {
    if (!(g.page >= 0 && g.page < r.pages)) throw new Error(`page ${g.page} ${hint}`);
    for (const p of g.strokes.flat()) if (!(p.x > -2 && p.x < 796 && p.y > -4 && p.y < 1127)) throw new Error(`"${g.char}" at ${p.x},${p.y} ${hint}`);
  }
  if (mathText(n.renderedText) !== n.renderedText) throw new Error(`changes when written again: ${mathText(n.renderedText)} ${hint}`);
  mathReadable(text);
  return { ...r, text: n.renderedText };
};

const ATOMS = ['x', 'y', 'a', 'n', '2', '17', '0{,}5', '\\pi', '\\alpha', 'x_1', 't_W', 'f(x)', '\\infty', '|x|', '\\vec{v}', '\\overline{AB}', 'e', '-3'];
const make = (seed: number) => {
  const rand = random(seed), pick = <T,>(a: T[]) => a[Math.floor(rand() * a.length)];
  const tex = (d: number): string => {
    if (d <= 0) return pick(ATOMS);
    const a = tex(d - 1), b = tex(d - 2), c = pick(ATOMS);
    return pick([
      `\\frac{${a}}{${tex(d - 1)}}`, `\\frac{${b}}{${a}}`, `\\sqrt{${a}}`, `\\sqrt[3]{${a}}`, `${c}^{${a}}`, `\\left(${a}\\right)^{${b}}`,
      `${a} + ${b}`, `${a} \\cdot ${b}`, `${a} = ${b}`, `\\sum_{i=1}^{n} ${a}`, `\\int_{0}^{${b}} ${a}\\,dx`, `\\lim_{x \\to ${b}} ${a}`,
      `\\begin{pmatrix} ${a} & ${c} \\\\ ${c} & ${b} \\end{pmatrix}`, `\\begin{cases} ${a} & x > 0 \\\\ ${b} & x \\le 0 \\end{cases}`,
      `\\boxed{${a}}`, '\\binom{n}{k}', `\\overline{${a}}`, `\\underbrace{${a}}_{\\text{zwei Teile}}`, `\\left|${a}\\right|`, `${a} \\overset{!}{=} ${c}`, `\\ln\\left(${a}\\right)`,
    ]);
  };
  return { rand, pick, tex };
};

describe('anything one can paste', () => {
  it('writes 1500 random formulas completely', () => {
    const problems: string[] = [];
    for (let i = 0; i < 1500; i++) {
      const { tex, pick } = make(i), source = `$${tex(1 + i % 5)}$`;
      try {
        const r = check(source, pick<Partial<Note['settings']>>([{}, { size: 40 }, { size: 20 }, { paper: 'grid' }]));
        if (r.missing.length || /[\\{}$]/.test(r.text)) problems.push(`left over ${r.missing} ${source} -> ${r.text}`);
      } catch (e) { problems.push(String(e)); }
    }
    expect(problems.length, problems.sort((a, b) => a.length - b.length).slice(0, 6).join('\n')).toBe(0);
  }, 60000);

  it('survives 3000 cut off, mixed up and senseless inputs', () => {
    const bits = ['\\frac', '{', '}', '\\sqrt', '[', ']', '(', ')', '^', '_', '$', '$$', '\\[', '\\]', '\\(', '\\)', '\\left', '\\right', '\\begin{pmatrix}', '\\end{pmatrix}', '\\\\', '&', ' ', '\n', 'x', '12',
      '\u2044', '\u221a', '\u27e6', '\u27e7', '\u2983', '\u25ad(', '\u203e(', '\u23df(', '|', '| a | b |', '\n- ', '**', '1. ', '# ', '/', '*', '~', '=', '<=', '\t', '\u00b2', '\u2081', '\u20d7', '\\text{', '%', '\\', 'Wort'];
    const problems: string[] = [];
    for (let i = 0; i < 3000; i++) {
      const { rand, pick, tex } = make(i + 9000);
      let s = i % 3 ? Array.from({ length: 1 + Math.floor(rand() * 25) }, () => pick(bits)).join('') : `Text $${tex(3)}$ und \\[ ${tex(2)} \\] Ende`;
      if (i % 3 === 0) s = s.slice(0, Math.floor(rand() * s.length));
      const n = newNote();
      try {
        n.renderedText = mathText(s); mathReadable(s);
        for (const g of layout(n, []).glyphs) for (const p of g.strokes.flat()) if (!Number.isFinite(p.x + p.y) || p.x > 800 || p.x < -6) throw new Error(`"${g.char}" ${p.x},${p.y}`);
      } catch (e) { problems.push(`${e} ${JSON.stringify([s, n.renderedText])}`); }
    }
    expect(problems.length, problems.sort((a, b) => a.length - b.length).slice(0, 6).join('\n')).toBe(0);
  }, 60000);
});
