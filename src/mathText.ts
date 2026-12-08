/** Turns LaTeX that a language model writes ($\pi r^2$, \(\frac{1}{2}\)) into readable text with Unicode symbols (π r², ½). */
const SUP: Record<string, string> = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '+': '⁺', '-': '⁻', 'a': 'ᵃ', 'b': 'ᵇ', 'c': 'ᶜ', 'd': 'ᵈ', 'e': 'ᵉ', 'i': 'ⁱ', 'k': 'ᵏ', 'm': 'ᵐ', 'n': 'ⁿ', 't': 'ᵗ', 'x': 'ˣ', 'y': 'ʸ', 'z': 'ᶻ', '(': '⁽', ')': '⁾' };
const SUB: Record<string, string> = { '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄', '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉', 'a': 'ₐ', 'e': 'ₑ', 'x': 'ₓ', '+': '₊', '-': '₋' };
const SYMBOLS: Record<string, string> = {
  pi: 'π', Pi: 'Π', alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', Delta: 'Δ', epsilon: 'ε', varepsilon: 'ε', lambda: 'λ', mu: 'μ', sigma: 'σ', Sigma: 'Σ', omega: 'ω', Omega: 'Ω', phi: 'φ', varphi: 'φ', rho: 'ρ', theta: 'θ', tau: 'τ',
  cdot: '·', times: '×', div: '÷', pm: '±', le: '≤', leq: '≤', ge: '≥', geq: '≥', neq: '≠', ne: '≠', approx: '≈', infty: '∞', int: '∫', sum: 'Σ', prod: 'Π', to: '→', rightarrow: '→', Rightarrow: '⇒', leftrightarrow: '↔', Leftrightarrow: '⇔', in: '∈', cdots: '⋯', ldots: '…', dots: '…', degree: '°', circ: '°', partial: '∂', sqrt: '√', perp: '⊥', parallel: '∥', angle: '∠', mathbb: '',
};
const script = (s: string, map: Record<string, string>, mark: string) => [...s].every(c => map[c]) ? [...s].map(c => map[c]).join('') : `${mark}(${s})`;

export function mathText(text: string): string {
  return text.replace(/\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)/g, (_m, a, b, c, d) => latex(a ?? b ?? c ?? d))
    .replace(/\\(pi|cdot|approx|int|infty|sqrt)\b/g, (_m, k) => SYMBOLS[k]); // stray commands outside $…$
}

function latex(src: string): string {
  let s = src.trim();
  s = s.replace(/\\(left|right|bigl|bigr|Bigl|Bigr|big|Big|displaystyle|textstyle)\b/g, '').replace(/\\[,;:! ]/g, ' ').replace(/\\(mathrm|text|textbf|mathbf|operatorname)\{([^{}]*)\}/g, '$2');
  s = s.replace(/\\[dt]?frac(\d)(\d)/g, '\\frac{$1}{$2}');
  for (let i = 0; i < 4; i++) {
    s = s.replace(/\\[dt]?frac\{([^{}]*)\}\{([^{}]*)\}/g, (_m, n, d) => n === '1' && d === '2' ? '½' : n === '1' && d === '3' ? '⅓' : n === '1' && d === '4' ? '¼' : `${/^[\w.]+$/.test(n) ? n : `(${n})`}/${/^[\w.]+$/.test(d) ? d : `(${d})`}`)
      .replace(/\\sqrt\{([^{}]*)\}/g, (_m, x) => /^[\w.]+$/.test(x) ? `√${x}` : `√(${x})`);
  }
  s = s.replace(/\\([A-Za-z]+)/g, (m, k) => k in SYMBOLS ? SYMBOLS[k] : m.slice(1));
  s = s.replace(/\^\{([^{}]*)\}|\^(\S)/g, (_m, a, b) => script(a ?? b, SUP, '^')).replace(/_\{([^{}]*)\}|_(\S)/g, (_m, a, b) => script(a ?? b, SUB, '_'));
  return s.replace(/[{}]/g, '').replace(/\s+/g, ' ').trim();
}
