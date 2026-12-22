import { type Glyph, type Stroke } from './model';
import { SCRIPTS } from './demo';
import { turnCorners } from './natural';

/**
 * Formulas set the way one writes them on paper: fractions with a bar, small raised exponents, a root
 * with its line over everything below it, "t → ∞" under "lim", brackets as tall as their content.
 *
 * In the text a formula is one readable line (made by mathText.ts):
 *   600⁄(1+599e^(-0,6t))   √(b²-4ac)   lim_(t→∞)   t_W   ⟦1; 2; 3⟧ column   ⦃a; b⦄ cases   ⟬…⟭ determinant   ▭(…) boxed result
 *   ‾(A∪B) line above   ⏟(1+…+n)_(n Summanden) ⏞(…)^(…) curly bracket below or above   =^(!) →^(Δ) written above a sign
 * "⁄" is the fraction slash U+2044; the ordinary "/" (km/h, 1/2 Liter) is written as a slash.
 */
export const FRACTION = '⁄';
type Node =
  | { t: 'text'; s: string }
  | { t: 'space' }
  | { t: 'group'; open: string; close: string; body: Node[] }
  | { t: 'frac'; num: Node[]; den: Node[] }
  | { t: 'root'; index: Node[]; body: Node[] }
  | { t: 'script'; base: Node | null; sup?: Node[]; sub?: Node[] }
  | { t: 'matrix'; kind: '⟦' | '⟬' | '⦃'; rows: Node[][][] }
  | { t: 'choose'; n: Node[]; k: Node[] }
  | { t: 'boxed'; body: Node[] }
  | { t: 'over'; body: Node[]; arrow: boolean }
  | { t: 'brace'; body: Node[]; below: boolean };

/** Measures relative to the baseline: `up` above it, `down` below it, in glyph units (a capital is about 74 high). */
export type Box = { w: number; up: number; down: number; parts: { char: string; glyph: Glyph; x: number; y: number; k: number }[]; lines: Stroke[] };
/** How the surrounding layout writes letters: glyphs of a word and the pen stroke joining two letters. */
export type Pen = { glyphs: (word: string) => Glyph[]; gap: number; /** Width of a space. */ space: number; line: (x1: number, y1: number, x2: number, y2: number) => Stroke; smooth: (s: Stroke) => Stroke; rand: () => number };

const CLOSE: Record<string, string> = { '(': ')', '[': ']', '{': '}', '⟦': '⟧', '⟬': '⟭', '⦃': '⦄' };
const FUNCTION = /^(?:sin|cos|tan|cot|arcsin|arccos|arctan|sinh|cosh|tanh|log|ln|lg|exp|lim|max|min|sup|inf|det|mod)$/;
const LIMITS = /^(?:lim|max|min|sup|inf|[∑∏=≈≠≤≥⇒⇔→←↔⇌≡])$/;
/** Binomial coefficient: (n über k). Short signs only, so "(Brücke über Fluss)" stays text. */
const CHOOSE = /^([^\s\p{L}]{1,4}|\p{L}) über ([^\s\p{L}]{1,4}|\p{L})$/u;
const LETTER = /[\p{L}\p{M}]/u;
const isScript = (c: string | undefined, kind: 'sup' | 'sub') => !!c && SCRIPTS[c]?.kind === kind;

function matching(chars: string[]): Map<number, number> {
  const open: number[] = [], pairs = new Map<number, number>();
  chars.forEach((c, i) => {
    if (CLOSE[c]) open.push(i);
    else if (Object.values(CLOSE).includes(c)) for (let k = open.length - 1; k >= 0; k--) if (CLOSE[chars[open[k]]] === c) { pairs.set(open[k], i); open.length = k; break; }
  });
  return pairs;
}

/** Splits the inside of a matrix at "; " or ", ", but not within brackets: f(a, b) or a matrix in a matrix stay whole. */
function splitTop(s: string, mark: string): string[] {
  const out = ['']; let depth = 0;
  for (let i = 0; i < s.length; i++) {
    if (CLOSE[s[i]]) depth++; else if (depth && Object.values(CLOSE).includes(s[i])) depth--;
    if (!depth && s[i] === mark && s[i + 1] === ' ') { out.push(''); i++; } else out[out.length - 1] += s[i];
  }
  return out;
}

/** The parts of a line that need formula layout, as [start, end) in UTF-16 offsets. Everything else is ordinary writing. */
export function formulaRanges(line: string): [number, number][] {
  if (!/ über |[\u0305\u20d7‾⏟⏞⁄√^_⟦⟬⦃▭∑∏∫∮\])·×÷±+₀-₉]/.test(line)) return [];
  const chars = Array.from(line), pairs = matching(chars), glued = new Array<boolean>(chars.length).fill(false);
  // Spaces inside a bracket belong to the formula when the bracket is part of it; in "(siehe x² und y)" they do not.
  for (const [a, b] of pairs) {
    const inner = chars.slice(a + 1, b).join('');
    const operand = /[⁄√^_▭‾⏟⏞]/.test(chars[a - 1] || '') || chars[b + 1] === FRACTION || /[⟦⟬⦃]/.test(chars[a]) || CHOOSE.test(inner);
    if (operand || (b - a < 80 && /[⁄√^_]/.test(inner) && !(inner.match(/\p{L}{3,}/gu) || []).some(w => !FUNCTION.test(w)))) for (let i = a; i <= b; i++) glued[i] = true;
  }
  const out: [number, number][] = [];
  let start = 0, offset = 0, from = 0;
  for (let i = 0; i <= chars.length; i++) {
    if (i < chars.length && (glued[i] || !/\s/.test(chars[i]))) { offset += chars[i].length; continue; }
    if (i > start && needsLayout(chars.slice(start, i))) out.push([from, offset]);
    if (i < chars.length) offset += chars[i].length;
    start = i + 1; from = offset;
  }
  return out;
}
function needsLayout(c: string[]): boolean {
  const all = c.join('');
  if (/:\/\/|^www\.|\p{L}@\p{L}/u.test(all)) return false; // addresses are ordinary writing
  if (/\p{L}([\u0305\u20d7])\p{L}\1/u.test(all)) return true;
  if (/\(\S{1,4} über \S{1,4}\)/.test(all)) return true;
  // A calculation such as 7,5·0,86ᵗ or k·f(t)·(S-f(t)): room around its signs. "Mathe+Physik" is not one.
  if (/[\p{L}\p{N})'][·×÷±+][\p{L}\p{N}(√]/u.test(all) && /[\d(·×]/.test(all) && !(all.match(/\p{L}{3,}/gu) || []).some(w => !FUNCTION.test(w) && ![...w].some(x => SCRIPTS[x]))) return true;
  return c.some((x, i) => {
    const prev = c[i - 1], next = c[i + 1];
    if (x === FRACTION || x === '√') return !!next && (x === '√' || !!prev);
    if (/[⟦⟬⦃]/.test(x)) return true;
    if (/[▭‾⏟⏞]/.test(x)) return next === '(';
    if (x === '^') return !!prev && /[\p{L}\p{M}\p{N})\]'∞|∑∏∫∮⟧=≈≠≤≥⇒⇔→←↔⇌≡]/u.test(prev) && !!next && /[\p{L}\p{N}(\-−+*]/u.test(next);
    if (x === '_') return !!prev && !!next && (/[)\]∑∏∫∮=⇒⇔→←⇌]/.test(prev) || (LETTER.test(prev) && (!LETTER.test(c[i - 2] || '') || (next === '(' && LIMITS.test(c.slice(Math.max(0, i - 3), i).join('')))))) && (next === '(' || (/[\p{L}\p{N}]/u.test(next) && !/[\p{L}\p{N}_]/u.test(c[i + 2] || '')));
    // The comma of x₁,₂ is small and lowered like its digits.
    if (x === ',' && isScript(prev, 'sub') && isScript(next, 'sub')) return true;
    // An index and an exponent on the same letter stand above each other.
    return isScript(x, 'sub') && isScript(next, 'sup') || isScript(x, 'sup') && isScript(next, 'sub') || (isScript(x, 'sup') || isScript(x, 'sub')) && !!prev && /[)\]]/.test(prev) && c.includes(FRACTION);
  });
}

function parse(src: string[]): Node[] {
  const pairs = matching(src);
  let i = 0;
  const seq = (end: number): Node[] => { const out: Node[] = []; while (i < end) item(out, end); return out; };
  const inside = (): Node[] => { const b = pairs.get(i)!; i++; const body = seq(b); i = b + 1; return body; };
  const run = (kind: 'sup' | 'sub', end: number): Node[] => { let s = ''; while (i < end && (isScript(src[i], kind) || (/[.,]/.test(src[i]) && s && i + 1 < end && isScript(src[i + 1], kind)))) s += SCRIPTS[src[i]]?.base ?? src[i], i++; return parse(Array.from(s)); };
  /** What a root, "^", "_" or a fraction bar applies to: a bracket (whose brackets are not written) or one number or letter. */
  const operand = (end: number, scripts: boolean): Node[] => {
    if (i >= end) return [];
    if (src[i] === '(' && pairs.has(i) && !(scripts && (/[\^_]/.test(src[pairs.get(i)! + 1] || '') || SCRIPTS[src[pairs.get(i)! + 1]]))) return inside();
    const out: Node[] = [];
    if (/[-−+]/.test(src[i]) && i + 1 < end) out.push({ t: 'text', s: src[i++] });
    if (src[i] === '√') { item(out, end); return out; }
    if (pairs.has(i)) { const open = src[i], close = CLOSE[open]; out.push({ t: 'group', open, close, body: inside() }); } else out.push({ t: 'text', s: atom(end) });
    while (scripts && i < end && (/[\^_]/.test(src[i]) || SCRIPTS[src[i]])) item(out, end);
    return out;
  };
  /** One number ("0,86") or one letter with its marks (a⃗, f'). */
  const atom = (end: number): string => {
    let s = src[i++];
    if (/\d/.test(s)) while (i < end && (/\d/.test(src[i]) || (/[.,]/.test(src[i]) && /\d/.test(src[i + 1] || '') && i + 1 < end))) s += src[i++];
    else if (LETTER.test(s)) while (i < end && (/\p{M}/u.test(src[i]) || src[i] === "'")) s += src[i++];
    return s;
  };
  const addScript = (out: Node[], key: 'sup' | 'sub', value: Node[]) => {
    const last = out.at(-1);
    if (last?.t === 'script' && !last[key]) last[key] = value;
    else { const base = last && last.t !== 'space' ? out.pop()! : null; out.push({ t: 'script', base, [key]: value }); }
  };
  const item = (out: Node[], end: number) => {
    const c = src[i];
    if (/\s/.test(c)) { i++; out.push({ t: 'space' }); return; }
    if (c === '√') { i++; const last = out.at(-1), index = last?.t === 'script' && !last.base && last.sup ? (out.pop(), last.sup) : []; out.push({ t: 'root', index, body: operand(end, true) }); return; }
    if (c === FRACTION && out.length && i + 1 < end) {
      i++; const last = out.pop()!, num = last.t === 'group' && last.open === '(' ? last.body : [last];
      out.push({ t: 'frac', num, den: operand(end, true) }); return;
    }
    if ((c === '^' || c === '_') && out.length && i + 1 < end) { i++; addScript(out, c === '^' ? 'sup' : 'sub', operand(end, false)); return; }
    if (SCRIPTS[c]) { const kind = SCRIPTS[c].kind; addScript(out, kind, run(kind, end)); return; }
    if (c === '▭' && src[i + 1] === '(' && pairs.has(i + 1)) { i++; out.push({ t: 'boxed', body: inside() }); return; }
    if (/[‾⏟⏞]/.test(c) && src[i + 1] === '(' && pairs.has(i + 1)) { i++; const body = inside(); out.push(c === '‾' ? { t: 'over', body, arrow: false } : { t: 'brace', body, below: c === '⏟' }); return; }
    if (/[⟦⟬⦃]/.test(c) && pairs.has(i)) {
      const inner = src.slice(i + 1, pairs.get(i)!).join(''); i = pairs.get(i)! + 1;
      out.push({ t: 'matrix', kind: c as '⟦', rows: splitTop(inner, ';').map(r => splitTop(r, ',').map(cell => parse(Array.from(cell.trim())))) }); return;
    }
    if (pairs.has(i)) {
      const inner = src.slice(i + 1, pairs.get(i)!).join(''), choose = c === '(' && inner.match(CHOOSE);
      if (choose) { i = pairs.get(i)! + 1; out.push({ t: 'choose', n: parse(Array.from(choose[1])), k: parse(Array.from(choose[2])) }); return; }
      const open = c; out.push({ t: 'group', open, close: CLOSE[open], body: inside() }); return;
    }
    if (LETTER.test(c)) {
      // One arrow or line over both letters of AB.
      let k = i; while (k + 1 < end && /\p{L}/u.test(src[k]) && /[\u0305\u20d7]/.test(src[k + 1]) && src[k + 1] === src[i + 1]) k += 2;
      if (k > i + 2) { out.push({ t: 'over', body: [{ t: 'text', s: src.slice(i, k).filter((_, n) => !(n % 2)).join('') }], arrow: src[i + 1] === '\u20d7' }); i = k; return; }
      let j = i; while (j < end && LETTER.test(src[j]) && !SCRIPTS[src[j]]) j++;
      const word = src.slice(i, j).join('');
      // "lim" and "ln" stay together; before an index, exponent or fraction bar only the last letter counts.
      if (!FUNCTION.test(word) && src[j] === FRACTION) { let k = j - 1; while (k > i && /\p{M}/u.test(src[k])) k--; if (k > i) { out.push({ t: 'text', s: src.slice(i, k).join('') }); i = k; } out.push({ t: 'text', s: atom(end) }); return; }
      i = j; out.push({ t: 'text', s: word }); return;
    }
    out.push({ t: 'text', s: atom(end) });
  };
  return seq(src.length);
}

const AXIS = 30; // height of the minus sign, where fraction bars run
const empty = (w = 0): Box => ({ w, up: 0, down: 0, parts: [], lines: [] });
/** Letters inside fractions and exponents shrink, but never below these sizes, however deep the nesting goes. */
const SMALLEST = .74, SMALLEST_SCRIPT = .57;
const scaled = (b: Box, k: number): Box => ({ w: b.w * k, up: b.up * k, down: b.down * k, parts: b.parts.map(p => ({ ...p, x: p.x * k, y: p.y * k, k: p.k * k })), lines: b.lines.map(s => s.map(p => ({ ...p, x: p.x * k, y: p.y * k }))) });
/** Puts `b` into `into`, moved by dx and by dy (down is positive). */
function put(into: Box, b: Box, dx: number, dy: number) {
  into.parts.push(...b.parts.map(p => ({ ...p, x: p.x + dx, y: p.y + dy })));
  into.lines.push(...b.lines.map(s => s.map(p => ({ ...p, x: p.x + dx, y: p.y + dy }))));
  if (b.parts.length || b.lines.length) { into.up = Math.max(into.up, b.up - dy); into.down = Math.max(into.down, b.down + dy); }
}
const OPERATOR = /^[+\-−·×÷±∓=≈≠≤≥<>⇒⇔→∈∉⊂⊆∩∪∥⊥:≡∝]$/;

/** The boxes of a formula, one per place where a line that is too long may be broken. */
export function formulaBoxes(source: string, pen: Pen): Box[] {
  /** Nobody centres or measures exactly: a little to one side or the other. */
  const off = (by: number) => (pen.rand() + pen.rand() - 1) * by;
  const text = (s: string): Box => {
    const chars = Array.from(s), box = empty();
    pen.glyphs(s).forEach((glyph, i) => {
      const pts = glyph.strokes.flat();
      box.parts.push({ char: chars[i], glyph, x: box.w, y: 0, k: 1 });
      if (pts.length) { box.up = Math.max(box.up, 80 - Math.min(...pts.map(p => p.y))); box.down = Math.max(box.down, Math.max(...pts.map(p => p.y)) - 80); }
      box.w += glyph.advance * (1 + (glyph.glue ? 0 : pen.gap));
    });
    return box;
  };
  /** A bracket glyph stretched to the height of what it encloses. */
  const bracket = (char: string, up: number, down: number): Box => {
    if (up <= 88 && down <= 26) return text(char);
    const g = pen.glyphs(char)[0], pts = g.strokes.flat(), y1 = Math.min(...pts.map(p => p.y)), y2 = Math.max(...pts.map(p => p.y)), top = 80 - up - 5, bottom = 80 + down + 5;
    return { w: g.advance, up: up + 5, down: down + 5, lines: [], parts: [{ char, x: 0, y: 0, k: 1, glyph: { ...g, strokes: g.strokes.map(s => s.map(p => ({ ...p, y: top + (p.y - y1) / Math.max(1, y2 - y1) * (bottom - top) }))) } }] };
  };
  const enclose = (open: string, inner: Box, close: string, pad = 0): Box => {
    const box = empty(), a = open ? bracket(open, inner.up, inner.down) : empty(), b = close ? bracket(close, inner.up, inner.down) : empty();
    put(box, a, 0, 0); put(box, inner, a.w + pad, 0); put(box, b, a.w + inner.w + pad * 2, 0); box.w = a.w + inner.w + b.w + pad * 2; return box;
  };
  let tall: { up: number; down: number } | null = null;
  const row = (nodes: Node[], depth: number, z: number): Box => { const box = empty(); for (const b of list(nodes, depth, z)) { put(box, b, box.w, 0); box.w += b.w; } return box; };
  /** `z` is the size this part finally gets on the page (1 = normal letters). */
  const list = (nodes: Node[], depth: number, z: number): Box[] => nodes.map((n, i) => {
    // The bar of "… |₀¹" and |a⁄b| is as tall as what stands next to it.
    const bar = n.t === 'text' ? n.s === '|' : n.t === 'script' && n.base?.t === 'text' && n.base.s === '|', near = bar ? [nodes[i - 1], nodes[i + 1]].filter(x => x && /^(?:frac|root|script|matrix)$/.test(x.t)).map(x => one(x, depth, z)) : [];
    tall = near.length ? { up: Math.max(...near.map(x => x.up)), down: Math.max(...near.map(x => x.down)) } : null;
    const b = one(n, depth, z); tall = null;
    // Room around + and · ; a sign at the beginning ("-0,1t") stays close to its number.
    const prev = nodes[i - 1], binary = (n.t === 'text' && OPERATOR.test(n.s) || n.t === 'script' && n.base?.t === 'text' && OPERATOR.test(n.base.s)) && i > 0 && prev.t !== 'space' && !(prev.t === 'text' && OPERATOR.test(prev.s)) && nodes[i + 1] && nodes[i + 1].t !== 'space';
    const before = n.t === 'frac' ? 9 : binary && depth < 2 ? 7 : 0, after = n.t === 'frac' ? 9 : before;
    if (!before && !after) return b;
    const box = empty(b.w + before + after); put(box, b, before, 0); return box;
  });
  const stack = (rows: Node[][][], depth: number, left: boolean, z: number): Box => {
    const cells = rows.map(r => r.map(c => scaled(row(c, depth, z * .88), .88))), cols = Math.max(...cells.map(r => r.length));
    const widths = Array.from({ length: cols }, (_, c) => Math.max(0, ...cells.map(r => r[c]?.w || 0)));
    const ups = cells.map(r => Math.max(62, ...r.map(c => c.up))), downs = cells.map(r => Math.max(8, ...r.map(c => c.down))), gap = 26;
    const total = ups.reduce((a, b) => a + b, 0) + downs.reduce((a, b) => a + b, 0) + gap * (rows.length - 1), box = empty();
    let y = -AXIS - total / 2;
    cells.forEach((r, i) => { y += ups[i]; let x = 0; r.forEach((c, k) => { put(box, c, x + (left ? 0 : (widths[k] - c.w) / 2), y); x += widths[k] + 44; }); y += downs[i] + gap; });
    box.w = widths.reduce((a, b) => a + b, 0) + 44 * (cols - 1); box.up = Math.max(box.up, total / 2 + AXIS); box.down = Math.max(box.down, total / 2 - AXIS);
    return box;
  };
  const one = (n: Node, depth: number, z: number): Box => {
    /** A part written at `k` of the current size, but not smaller than `least` on the page. */
    const small = (nodes: Node[], down: number, k: number, least: number) => { const q = Math.min(1, Math.max(k, least / z)); return scaled(row(nodes, depth + down, z * q), q); };
    switch (n.t) {
      case 'space': return empty(depth ? 20 : pen.space);
      case 'text': return n.s === '|' && tall ? bracket('|', tall.up, tall.down) : text(n.s);
      case 'over': {
        const inner = row(n.body, depth, z), box = empty(inner.w), y = -Math.max(inner.up, 50) - 13; put(box, inner, 0, 0);
        box.lines.push(pen.line(2 + off(3), y, inner.w - 3 + off(3), y - 1)); if (n.arrow) box.lines.push(pen.smooth([{ x: inner.w - 13, y: y - 8, p: .5 }, { x: inner.w - 2, y: y - 1, p: .5 }, { x: inner.w - 13, y: y + 7, p: .5 }]));
        box.up = Math.max(box.up, -y + (n.arrow ? 9 : 2)); return box;
      }
      case 'brace': {
        const inner = row(n.body, depth, z), w = inner.w, box = empty(w), s = n.below ? 1 : -1, y = n.below ? Math.max(inner.down, 4) + 13 : -Math.max(inner.up, 60) - 9; put(box, inner, 0, 0);
        box.lines.push(pen.smooth([[1, 0], [6, 8], [w * .25, 9], [w / 2 - 9, 10], [w / 2, 19], [w / 2 + 9, 10], [w * .75, 9], [w - 6, 8], [w - 1, 0]].map(([x, d]) => ({ x: x + off(2), y: y + s * (d + off(2)), p: .5 }))));
        if (n.below) box.down = y + 21; else box.up = -y + 20; return box;
      }
      case 'group': return enclose(n.open, row(n.body, depth, z), n.close);
      case 'frac': {
        // Small enough to stay between its neighbours' lines, large enough to read; a fraction in a fraction shrinks once more.
        const k = depth ? .88 : .86, num = small(n.num, 1, k, SMALLEST), den = small(n.den, 1, k, SMALLEST), w = Math.max(num.w, den.w) + 12, box = empty(w), gap = 15;
        const side = (b: Box) => Math.max(0, Math.min(w - b.w, (w - b.w) / 2 + off(Math.min(16, (w - b.w) * .35))));
        put(box, num, side(num), -AXIS - gap - num.down - Math.abs(off(4))); put(box, den, side(den), -AXIS + gap + den.up + Math.abs(off(4)));
        box.lines.push(pen.line(off(5), -AXIS, w + off(6), -AXIS - 1)); return box;
      }
      case 'root': {
        const inner = row(n.body, depth, z), high = inner.up + inner.down, top = -Math.max(inner.up, 50) - 16, bottom = Math.max(inner.down, 0) - 1, box = empty(), hook = 24 + Math.min(22, Math.max(0, high - 90) * .09), end = hook + inner.w + 9 + off(8), lift = Math.min(6, inner.w * .03) * pen.rand();
        const index = n.index.length ? small(n.index, 2, .55, .42) : null, x = index ? Math.max(0, index.w - 10) : 0;
        put(box, inner, x + hook + 3, 0);
        const mid = Math.max(bottom + (top - bottom) * .42, bottom - 60);
        // One movement: short hook, down, up in a slight curve and round the corner into the long line.
        const foot = { x: x + hook * .5 + off(2), y: bottom + off(3) }, corner = { x: x + hook - 1 + off(3), y: top }, up = pen.line(foot.x, foot.y, corner.x, corner.y), bar = pen.line(corner.x, corner.y, x + end, top - lift);
        const shift = { x: corner.x - bar[0].x, y: corner.y - bar[0].y };
        box.lines.push(turnCorners([{ x, y: mid + 6, p: .5 }, { x: x + hook * .24, y: mid + off(3), p: .5 }, { x: foot.x, y: foot.y, p: .5 }, ...up.slice(1, -1), { ...corner, p: .5 }, ...bar.slice(1).map(q => ({ ...q, x: q.x + shift.x, y: Math.min(q.y + shift.y, top + 5) }))], 5));
        if (index) put(box, index, 0, mid - 5 - index.down);
        box.up = Math.max(box.up, -top + 2); box.down = Math.max(box.down, bottom); box.w = x + end + 3; return box;
      }
      case 'script': {
        let base = n.base ? one(n.base, depth, z) : empty(); const box = empty(base.w); put(box, base, 0, 0);
        const name = n.base?.t === 'text' ? n.base.s : '';
        if (LIMITS.test(name) || n.base?.t === 'brace') {
          const above = n.sup && small(n.sup, 2, .66, SMALLEST_SCRIPT), below = n.sub && small(n.sub, 2, .68, SMALLEST_SCRIPT), w = Math.max(base.w, above?.w || 0, below?.w || 0), wide = empty(w + 10);
          // The arrow is as long as the word above it.
          if (/[→←]/.test(name)) { const longer = Math.max(0, w - base.w), half = base.w / 2; base = { ...base, w, parts: base.parts.map(p => ({ ...p, glyph: { ...p.glyph, strokes: p.glyph.strokes.map(st => st.map(o => ({ ...o, x: o.x > half ? o.x + longer : o.x }))) } })) }; }
          put(wide, base, (w - base.w) / 2, 0);
          if (above) put(wide, above, (w - above.w) / 2, -base.up - 13 - above.down);
          if (below) put(wide, below, (w - below.w) / 2, base.down + 12 + below.up);
          return wide;
        }
        const k = depth ? .78 : .7, raised = n.base?.t !== 'text' || /[∫∮|]/.test(name);
        const sup = n.sup && small(n.sup, 2, k, SMALLEST_SCRIPT), sub = n.sub && small(n.sub, 2, k, SMALLEST_SCRIPT), x = base.w + (name === '∫' ? -2 : 1);
        // Exponents all start at one height; on a tall bracket or root they sit at its upper end.
        const low = Math.max(14, raised ? base.down - (name === '∫' ? -4 : 4) : 0) + (sub ? Math.max(0, sub.up - 50) : 0);
        let high = Math.max(38, raised ? base.up - 38 : 0) + (sup ? Math.max(0, sup.down - 10) : 0);
        // Index and exponent above each other do not touch.
        if (sup && sub) high = Math.max(high, sub.up - low + 9 + sup.down);
        if (sup) put(box, sup, x + (sub ? 3 : 0) + Math.abs(off(3)), -high - Math.abs(off(5)));
        if (sub) put(box, sub, x, low);
        box.w = x + Math.max(sup ? sup.w + (sub ? 3 : 0) : 0, sub?.w || 0) + 3; return box;
      }
      case 'choose': return enclose('(', stack([[n.n], [n.k]], depth, false, z), ')');
      case 'matrix': {
        const inner = stack(n.rows, depth, n.kind === '⦃', z);
        if (n.kind !== '⟬') return enclose(n.kind === '⟦' ? '(' : '{', inner, n.kind === '⟦' ? ')' : '', 3);
        const box = empty(inner.w + 24); put(box, inner, 12, 0);
        for (const x of [2, inner.w + 22]) box.lines.push(pen.line(x, -inner.up - 5, x, inner.down + 5));
        return box;
      }
      case 'boxed': {
        const inner = row(n.body, 0, z), box = empty(inner.w + 44), x2 = inner.w + 43, y1 = -Math.max(inner.up, 74) - 15, y2 = Math.max(inner.down, 14) + 15; put(box, inner, 22, 0);
        // Drawn round in one go: the corners are soft and the end does not quite meet the beginning.
        const c = [[1 + off(4), y1 + off(4)], [x2 + off(4), y1 + off(5)], [x2 + off(4), y2 + off(4)], [1 + off(4), y2 + off(5)]], path: Stroke = [];
        c.forEach(([x, y], i) => { const [ex, ey] = i === 3 ? [c[0][0] + off(5), c[0][1] - 4 - pen.rand() * 5] : c[i + 1]; path.push({ x, y, p: .5 }, ...pen.line(x, y, ex, ey).slice(1, i === 3 ? undefined : -1)); });
        box.lines.push(turnCorners(path, 9));
        box.up = -y1 + 2; box.down = y2 + 14; return box;
      }
    }
  };
  return list(parse(Array.from(source)), 0, 1);
}
