import { type Glyph, type Stroke } from './model';

/** Small irregularities of a real hand. Measures in glyph units (baseline y=80, a capital is about 74 high). */
const wide = (rand: () => number) => rand() + rand() - 1; // -1 … 1, mostly near 0

/** The same letter written once more: a little turned, slanted, larger or smaller and bent, never the exact copy.
 *  The baseline, the advance and the number of points stay, so the layout does not change. */
export function vary(g: Glyph, rand: () => number, amount = 1): Glyph {
  if (g.raster || g.hiddenByRaster || !g.strokes.length) return g;
  const turn = wide(rand) * .05 * amount, slant = wide(rand) * .07 * amount, sx = 1 + wide(rand) * .06 * amount, sy = 1 + wide(rand) * .06 * amount;
  const ax = wide(rand) * 2.6 * amount, ay = wide(rand) * 2.6 * amount, fx = rand() * 6.28, fy = rand() * 6.28, cx = g.advance / 2;
  return { ...g, strokes: g.strokes.map(s => s.map(p => {
    const x = (p.x - cx) * sx, y = (p.y - 80) * sy;
    return { ...p, x: cx + x - y * (slant + turn) + ax * (Math.sin(y / 26 + fx) - Math.sin(fx)), y: 80 + y + x * turn + ay * (Math.sin(x / 20 + fy) - Math.sin(fy)) * .6 };
  })) };
}

/** A line drawn without a ruler: slightly tilted, bowed and unsteady. `unit` is the size of a glyph unit in the given coordinates. */
export function freeLine(x1: number, y1: number, x2: number, y2: number, rand: () => number, unit = 1): Stroke {
  const length = Math.hypot(x2 - x1, y2 - y1) || 1, n = Math.max(4, Math.round(length / (9 * unit))), nx = -(y2 - y1) / length, ny = (x2 - x1) / length;
  const reach = Math.min(1, length / (120 * unit)) * unit, bow = wide(rand) * 7 * reach, tilt = wide(rand) * 10 * reach, wave = (.4 + rand()) * .9 * reach, f = 110 + rand() * 120, phase = rand() * 6.28;
  const points: Stroke = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, w = bow * 4 * t * (1 - t) + tilt * (t - .5) + wave * Math.sin(t * length / unit / f * 6.28 + phase);
    points.push({ x: x1 + (x2 - x1) * t + nx * w, y: y1 + (y2 - y1) * t + ny * w, p: .5 });
  }
  return points;
}

/** Rounds the corners of a path: a pen that turns quickly does not stop at the corner. */
export function turnCorners(points: Stroke, radius: number): Stroke {
  const out: Stroke = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i - 1], b = points[i], c = points[i + 1], la = Math.hypot(a.x - b.x, a.y - b.y) || 1, lc = Math.hypot(c.x - b.x, c.y - b.y) || 1;
    const cos = ((a.x - b.x) * (c.x - b.x) + (a.y - b.y) * (c.y - b.y)) / la / lc;
    if (cos < -.8) { out.push(b); continue; }
    const ra = Math.min(radius, la * .45) / la, rc = Math.min(radius, lc * .45) / lc;
    const s = { x: b.x + (a.x - b.x) * ra, y: b.y + (a.y - b.y) * ra }, e = { x: b.x + (c.x - b.x) * rc, y: b.y + (c.y - b.y) * rc };
    for (const t of [0, .25, .5, .75, 1]) out.push({ p: b.p, x: (1 - t) ** 2 * s.x + 2 * t * (1 - t) * b.x + t * t * e.x, y: (1 - t) ** 2 * s.y + 2 * t * (1 - t) * b.y + t * t * e.y });
  }
  out.push(points.at(-1)!); return out;
}
