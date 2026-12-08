import { describe, expect, it } from 'vitest';
import { mathText } from '../src/mathText';

describe('mathText', () => {
  it('turns LaTeX into readable symbols', () => {
    expect(mathText('$\\pi$ steht vorne')).toBe('π steht vorne');
    expect(mathText('\\(V=\\pi\\int_a^b f(x)^2\\,dx\\)')).toBe('V=π∫ₐᵇ f(x)² dx');
    expect(mathText('$(e^x)^2=e^{2x}$')).toBe('(eˣ)²=e²ˣ');
    expect(mathText('$\\frac{192}{5}\\pi$')).toBe('192/5π');
    expect(mathText('Faktor $\\tfrac12$')).toBe('Faktor ½');
    expect(mathText('$\\sqrt{x+1}$')).toBe('√(x+1)');
  });
  it('leaves normal text alone', () => {
    expect(mathText('Kosten: 5 $ pro Stück')).toBe('Kosten: 5 $ pro Stück');
  });
});
