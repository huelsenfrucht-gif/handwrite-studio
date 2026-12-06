import { describe, expect, it } from 'vitest';
import { pathData } from '../src/model';

describe('pathData', () => {
  it('zeichnet einen wachsenden Strich neu (Stufe 3/4: nicht nur der erste Punkt)', () => {
    const s = [{ x: 1, y: 1, p: .5 }];
    expect(pathData(s)).toContain('l0.01');
    s.push({ x: 5, y: 5, p: .5 }, { x: 9, y: 2, p: .5 });
    expect(pathData(s)).toBe('M1.0,1.0 L5.0,5.0 L9.0,2.0');
  });
});
