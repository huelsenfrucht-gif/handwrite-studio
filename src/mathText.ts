/**
 * Turns the way AI chats and keyboards describe math into the real signs, so it can be written by hand:
 * LaTeX with or without its delimiters ($\sqrt{x}$, \(\frac{1}{2}\), a pasted "\pi r^2") and
 * typed shorthand (sqrt(16), x^2, <=, 3 * 4). Everything it produces has a glyph in the demo
 * handwriting (src/demo.ts). Normal text, prices, file names and code stay as they are.
 */
const pairs = (from: string, to: string) => { const t = [...to]; return Object.fromEntries([...from].map((c, i) => [c, t[i]])) as Record<string, string>; };
const SUP = pairs('0123456789+-−=()abcdefghijklmnoprstuvwxyzABDEGHIJKLMNOPRTUVW', '⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁻⁼⁽⁾ᵃᵇᶜᵈᵉᶠᵍʰⁱʲᵏˡᵐⁿᵒᵖʳˢᵗᵘᵛʷˣʸᶻᴬᴮᴰᴱᴳᴴᴵᴶᴷᴸᴹᴺᴼᴾᴿᵀᵁⱽᵂ');
const SUB = pairs('0123456789+-−=()aehijklmnoprstuvx', '₀₁₂₃₄₅₆₇₈₉₊₋₋₌₍₎ₐₑₕᵢⱼₖₗₘₙₒₚᵣₛₜᵤᵥₓ');
const SYMBOLS: Record<string, string> = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', vartheta: 'θ', iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ', varrho: 'ρ', sigma: 'σ', tau: 'τ', upsilon: 'υ', phi: 'φ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
  Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
  cdot: '·', times: '×', div: '÷', ast: '*', pm: '±', mp: '∓', le: '≤', leq: '≤', leqslant: '≤', ge: '≥', geq: '≥', geqslant: '≥', lt: '<', gt: '>', ll: '≪', gg: '≫', neq: '≠', ne: '≠', approx: '≈', equiv: '≡', cong: '≅', sim: '~', simeq: '≈', propto: '∝',
  infty: '∞', int: '∫', iint: '∫∫', oint: '∮', sum: '∑', prod: '∏', partial: '∂', nabla: '∇', prime: "'",
  to: '→', rightarrow: '→', longrightarrow: '→', mapsto: '↦', gets: '←', leftarrow: '←', uparrow: '↑', downarrow: '↓', Rightarrow: '⇒', Longrightarrow: '⇒', implies: '⇒', Leftarrow: '⇐', leftrightarrow: '↔', Leftrightarrow: '⇔', Longleftrightarrow: '⇔', iff: '⇔', rightleftharpoons: '⇌',
  in: '∈', notin: '∉', ni: '∋', subset: '⊂', subseteq: '⊆', supset: '⊃', supseteq: '⊇', cap: '∩', cup: '∪', emptyset: '∅', varnothing: '∅', setminus: '\\', forall: '∀', exists: '∃', nexists: '∄', land: '∧', wedge: '∧', lor: '∨', vee: '∨', neg: '¬', lnot: '¬', therefore: '∴',
  perp: '⊥', bot: '⊥', parallel: '∥', angle: '∠', measuredangle: '∠', triangle: 'Δ', degree: '°', circ: '∘', bullet: '•', ell: 'l', hbar: 'ħ', Re: 'Re', Im: 'Im',
  cdots: '…', ldots: '…', dots: '…', vdots: '…', ddots: '…', mid: '|', vert: '|', lvert: '|', rvert: '|', Vert: '∥', lVert: '∥', rVert: '∥', langle: '⟨', rangle: '⟩', lfloor: '⌊', rfloor: '⌋', lceil: '⌈', rceil: '⌉', lbrace: '{', rbrace: '}', lbrack: '[', rbrack: ']', backslash: '\\', checkmark: '✓', square: '■', blacksquare: '■', euro: '€',
  colon: ':', coloneqq: ':=', colonequals: ':=', nless: '≮', ngtr: '≯', nmid: '∤', subsetneq: '⊊', oplus: '⊕', otimes: '⊗', because: '∵', triangleq: '≙', corresponds: '≙', sdot: '·', star: '*', dagger: '†', bigcup: '∪', bigcap: '∩', iiint: '∫∫∫',
  longleftarrow: '←', longleftrightarrow: '↔', Longleftarrow: '⇐', hookrightarrow: '→', leadsto: '→', rightsquigarrow: '→', dotsc: '…', dotsb: '…', dotsm: '…', dotso: '…', bigstar: '★', AA: 'Å', pounds: '£', S: '§',
  quad: ' ', qquad: '  ', newline: '\n',
};
const FUNCTIONS = new Set('sin cos tan cot sec csc arcsin arccos arctan arccot arsinh arcosh artanh coth sinh cosh tanh log ln lg exp lim max min sup inf det dim ker gcd lcm ggT kgV deg arg mod'.split(' '));
const IGNORED = new Set('left right middle big Big bigg Bigg bigl bigr Bigl Bigr biggl biggr Biggl Biggr displaystyle textstyle scriptstyle limits nolimits nonumber notag hline hfill centering tiny small normalsize large Large LARGE huge Huge rm bf it strut mathstrut allowbreak noindent smallskip medskip bigskip'.split(' '));
const WRAPPERS = new Set('text textrm textbf textit textsf texttt mathrm mathbf mathit mathsf mathcal boldsymbol bm operatorname mbox hbox mathscr mathfrak pmb textnormal textsc num si unit cancel xcancel bcancel underline emph ce mathop mathbin mathrel'.split(' '));
const SETS = pairs('RNZQC', 'ℝℕℤℚℂ');
const ACCENTS: Record<string, string> = { vec: '\u20d7', overrightarrow: '\u20d7', bar: '\u0305', overline: '\u0305', hat: '\u0302', widehat: '\u0302', tilde: '\u0303', dot: '\u0307', ddot: '\u0308' };
const NEGATED: Record<string, string> = { '=': '≠', '∈': '∉', '∃': '∄' };
const ARGS = new Set(['frac', 'dfrac', 'tfrac', 'cfrac', 'sqrt', 'binom', 'dbinom', 'tbinom', 'mathbb', 'begin', 'end', 'not', 'color', 'textcolor', 'boxed', 'fbox', 'hspace', 'vspace', 'tag', 'label', 'overset', 'underset', 'stackrel', 'pmod', 'bmod', 'xrightarrow', 'xleftarrow', 'substack', 'underbrace', 'overbrace', 'phantom', 'hphantom', 'vphantom', 'SI', 'qty', 'colorbox', 'operatornamewithlimits']);
const known = (name: string) => name in SYMBOLS || name in ACCENTS || FUNCTIONS.has(name) || IGNORED.has(name) || WRAPPERS.has(name) || ARGS.has(name);

/** One number, one letter (with its index or exponent) or something already in brackets needs no extra brackets. */
const SCRIPT_CHARS = `[${[...new Set([...Object.values(SUP), ...Object.values(SUB)])].join('')}]*`;
const SINGLE = new RegExp(`^(?:\\d+(?:[.,]\\d+)?|\\p{L}\\p{M}*'*|[∞½⅓⅔¼¾])${SCRIPT_CHARS}$`, 'u');
const enclosed = (s: string) => { if (!/^\(.*\)$/s.test(s)) return false; let depth = 0; for (let i = 0; i < s.length; i++) { if (s[i] === '(') depth++; else if (s[i] === ')' && !--depth) return i === s.length - 1; } return false; };
const group = (s: string) => SINGLE.test(s) || enclosed(s) ? s : `(${s})`;
const scripted = (s: string, map: Record<string, string>, mark: string) => {
  // "n Summanden" keeps its space; "n - 1" is written close together. f⁽⁴⁾ keeps its brackets: f⁴ is something else.
  const flat = /[⟦⟬⦃]|\p{L}{2,}\s|\s\p{L}{2,}/u.test(s.trim()) ? s.trim() : s.replace(/\s+/g, '');
  if (!flat) return '';
  if (mark === '_' && /^\w+(?:[,/]\w+)+$/.test(flat) && [...flat].every(c => map[c] || c === ',' || c === '/')) return [...flat].map(c => map[c] || c).join(''); // x₁,₂
  return [...flat].every(c => map[c]) ? [...flat].map(c => map[c]).join('') : mark + (/^[^\ufdd0-\ufdef]$/u.test(flat) ? flat : `(${flat})`);
};
const superscript = (s: string) => { const t = s.trim(); return t === '∘' || t === '°' ? '°' : /^'+$/.test(t) ? t : t === '*' ? '*' : scripted(t, SUP, '^'); };

/** Reads LaTeX. `loose` is for text around formulas: only what is certainly math changes there. */
class Reader {
  private i = 0;
  private out = '';
  constructor(private src: string, private loose = false) {}

  read(): string { while (this.i < this.src.length) this.step(); return this.out; }
  private sub(src: string) { return new Reader(src).read().replace(/\s*\n\s*/g, '; ').replace(/[ \t]+/g, ' ').trim(); }
  private spaces() { while (/[ \t\n]/.test(this.src[this.i] || '')) this.i++; }
  private balanced(open: string, close: string): string | null {
    if (this.src[this.i] !== open) return null;
    let depth = 0;
    for (let j = this.i; j < this.src.length; j++) {
      if (this.src[j] === '\\') { j++; continue; }
      if (this.src[j] === open) depth++;
      else if (this.src[j] === close && !--depth) { const inner = this.src.slice(this.i + 1, j); this.i = j + 1; return inner; }
    }
    return null;
  }
  /** The next argument: {…}, a command such as \pi or \frac12, or one character. */
  private arg(): string {
    this.spaces();
    const inner = this.balanced('{', '}');
    if (inner !== null) return this.sub(inner);
    if (this.i >= this.src.length) return '';
    if (this.src[this.i] === '\\') { const part = new Reader(this.src.slice(this.i)); part.step(); this.i += part.i; return part.out.trim(); }
    if (this.src[this.i] === '{') { this.i++; return ''; } // the closing bracket is missing: the answer was cut off
    const c = String.fromCodePoint(this.src.codePointAt(this.i)!); this.i += c.length; return c;
  }
  private rawArg(): string { this.spaces(); return this.balanced('{', '}') ?? ''; }

  private step() {
    const c = this.src[this.i];
    if (c === '\\') return this.command();
    if (c === '^' || c === '_') return this.script(c);
    if (!this.loose) {
      if (c === '{' || c === '}') { this.i++; return; }
      if (c === '&') { this.i++; return; }
      if (c === '~') { this.i++; this.out += ' '; return; }
    }
    this.out += c; this.i++;
  }

  private script(mark: '^' | '_') {
    const prev = this.out.replace(/[ \t]+$/, '');
    if (this.loose) {
      const rest = this.src.slice(this.i + 1);
      const base = mark === '^' ? /[\p{L}\p{N})\]'∞]$/u.test(this.out)
        : /(?:^|[^\p{L}_])\p{L}$|[)\]∑∫∏]$/u.test(this.out) || (/[A-Z][a-z]?$/.test(this.out) && /^(?:\d{1,2}|\{\d{1,2}\})(?![\da-z_.])/.test(rest));
      const shape = rest.match(mark === '^' ? /^(?:\{|\(|[-−+]?\d+(?:,\d+)?|\\[a-zA-Z]|[\p{L}*](?!\p{L}))/u : /^(?:\{|\d{1,3}(?![\d_])|\\[a-zA-Z]|\p{L}(?![\p{L}_]))/u);
      if (!base || !shape) { this.out += mark; this.i++; return; }
      this.i++;
      if (/^[-−+]?\d/.test(shape[0])) { this.i += shape[0].length; this.out += scripted(shape[0], mark === '^' ? SUP : SUB, mark); return; }
      if (shape[0] === '(') { const inner = this.balanced('(', ')'); this.out += inner === null ? '^' : superscript(plain(inner)); return; }
    } else this.i++;
    const round = !this.loose && mark === '^' && this.src[this.i] === '(' ? this.balanced('(', ')') : null; // typed e^(2x)
    const a = round === null ? this.arg() : this.sub(round);
    if (!this.loose && /[^\s,;.:]$/.test(prev)) this.out = prev; // "x ^ 2" in LaTeX is still x²
    // Limits of a sum stand below and above the sign.
    if (/[∑∏](?:_(?:\([^()]*\)|.))?$/u.test(this.out) && a) { this.out += mark + (/^[^\ufdd0-\ufdef]$/u.test(a) ? a : `(${a})`); return; }
    this.out += mark === '^' ? superscript(a) : scripted(a, SUB, '_');
  }

  private command() {
    const rest = this.src.slice(this.i + 1), name = rest.match(/^[A-Za-z]+/)?.[0];
    if (!name) {
      const c = rest[0] || '';
      // Outside formulas "\*" or "\_" is Markdown, which cleanText takes care of.
      if (this.loose && !/^[,;:! ]$/.test(c)) { this.out += '\\' + c; this.i += 1 + c.length; return; }
      this.i += 1 + c.length;
      this.out += c === '\\' ? '\n' : c === '!' ? '' : /[,;: \n]/.test(c) ? ' ' : c === '|' ? '∥' : c;
      if (c === '\\') this.balanced('[', ']'); // row spacing: \\[4pt]
      return;
    }
    // "\cdotx" or "\pir" does not exist in LaTeX, but an unknown command stays readable (or, in text, untouched).
    if (!known(name)) { this.i += 1 + name.length; this.out += this.loose ? '\\' + name : name; return; }
    this.i += 1 + name.length;
    if (this.src[this.i] === '*' && /^(?:operatorname|tag|hspace|vspace)/.test(name)) this.i++;
    if (name in SYMBOLS) {
      if (/^[lr](?:vert|Vert)$/.test(name)) { if (name[0] === 'l') this.spaces(); else this.out = this.out.trimEnd(); }
      // The space after a command only ends its name when a letter follows ("\pi r"), so it stays as typed.
      this.out += SYMBOLS[name]; return;
    }
    if (FUNCTIONS.has(name)) {
      if (/[\p{L}\p{N})]$/u.test(this.out)) this.out += ' ';
      this.out += name;
      const script = this.src.slice(this.i).match(/^\s*([_^])/);
      if (script) { this.spaces(); if (/^(?:lim|max|min|sup|inf)$/.test(name) && script[1] === '_') { this.i++; this.out += `_(${this.arg()}) `; } else { const loose = this.loose; this.loose = false; this.script(script[1] as '^' | '_'); this.loose = loose; } }
      if (/^\s*[\p{L}\p{N}\\√]/u.test(this.src.slice(this.i)) && !/^\\(?:left|big|Big|[,;:! ])/.test(this.src.slice(this.i)) && !/\s$/.test(this.out)) { this.spaces(); this.out += ' '; }
      return;
    }
    if (IGNORED.has(name)) { if (this.src[this.i] === '.' && /^(?:left|right)$/.test(name)) this.i++; return; }
    if (WRAPPERS.has(name)) {
      const inner = this.rawArg(), text = /^(?:text|mbox|hbox|emph)/.test(name);
      this.out += name === 'operatorname' && !/\s$/.test(this.out) && /[\p{L}\p{N}]$/u.test(this.out) ? ' ' + inner
        : name === 'ce' ? inner.replace(/([A-Za-z)\]])(\d+)/g, (_m, a, n) => a + scripted(n, SUB, '')).replace(/\^\{?(\d*[+-])\}?/g, (_m, x) => scripted(x, SUP, '^')).replace(/<=>/g, '⇌').replace(/->/g, '→')
        : text ? inner.replace(/\\([%$&#_{} ])/g, '$1') : new Reader(inner).read();
      return;
    }
    if (name in ACCENTS) { const a = this.arg();
      if (a === '=') { this.out += /hat/.test(name) ? '≙' : a; return; }
      // One line over all of it: \overline{A \cup B} is not A̅ ∪ B̅.
      if (name === 'overline' && !/^[\p{L}\p{M}]*$/u.test(a)) { this.out += `‾${enclosed(a) ? a : `(${a})`}`; return; }
      this.out += [...a].map(c => /[\p{L}\p{N}]/u.test(c) ? (c + ACCENTS[name]).normalize('NFC') : c).join(''); return; }
    this.structure(name);
  }

  private structure(name: string) {
    switch (name) {
      case 'frac': case 'dfrac': case 'tfrac': case 'cfrac': {
        const n = this.arg(), d = this.arg(), follows = /^\s*(?:[\p{L}\p{N}(]|\\(?!right|cdot|times|div|quad|[,;:! \\]|[lg]eq?\b|neq?\b|pm|mp|approx|to\b|R|L|i)[a-zA-Z])/u.test(this.src.slice(this.i));
        if (!n || !d) { this.out += n || d; return; }
        const text = `${group(n)}⁄${group(d)}`; // U+2044: the layout writes it with a fraction bar (src/formula.ts)
        // 2 2⁄5 is a mixed number, 22⁄5 would be something else.
        if (/\d$/.test(this.out) && /^\d/.test(text)) this.out += ' ';
        this.out += /^\s*\^/.test(this.src.slice(this.i)) ? `(${text})` : follows ? text + ' ' : text;
        return;
      }
      case 'sqrt': {
        this.spaces(); const index = this.balanced('[', ']'), n = index === null ? '' : this.sub(index), x = this.arg();
        this.out += (n && n !== '2' ? superscript(n) : '') + '√' + (x && group(x)); return;
      }
      case 'boxed': case 'fbox': this.out += `▭(${spaced(this.arg())})`; return;
      case 'binom': case 'dbinom': case 'tbinom': { const n = this.arg(), k = this.arg(); this.out += `(${n} über ${k})`; return; }
      case 'mathbb': { const s = this.arg(); this.out += [...s].map(c => SETS[c] || c).join(''); return; }
      case 'not': { const s = this.arg(); this.out += NEGATED[s] || s; return; }
      case 'color': case 'hspace': case 'vspace': case 'label': case 'phantom': case 'hphantom': case 'vphantom': this.rawArg(); return;
      case 'textcolor': case 'colorbox': this.rawArg(); this.out += this.arg(); return;
      case 'tag': this.out += ` (${this.rawArg()})`; return;
      case 'overset': case 'stackrel': { const top = this.arg(), base = this.arg(); this.out += base === '=' && /^[\^∧]$/.test(top) ? '≙' : top ? `${base}^(${top}) ` : base; return; }
      case 'underset': { const below = this.arg(), base = this.arg(); this.out += below ? `${base}_(${below}) ` : base; return; }
      case 'substack': this.out += this.rawArg().split('\\\\').map(r => this.sub(r)).filter(Boolean).join(', '); return;
      case 'underbrace': case 'overbrace': this.out += `${name === 'underbrace' ? '⏟' : '⏞'}(${this.arg()})`; return;
      case 'SI': case 'qty': { const n = this.arg(), unit = this.arg(); this.out += `${n} ${unit}`; return; }
      case 'operatornamewithlimits': this.out += this.arg(); return;
      case 'xrightarrow': case 'xleftarrow': { this.balanced('[', ']'); const a = this.arg(), sign = name === 'xrightarrow' ? '→' : '←'; this.out += a ? `${sign}^(${a}) ` : sign; return; }
      case 'pmod': this.out += ` (mod ${this.arg()})`; return;
      case 'bmod': this.out += ' mod '; return;
      case 'begin': return this.environment();
      case 'end': this.rawArg(); return;
    }
  }

  private environment() {
    const kind = this.rawArg(), begin = `\\begin{${kind}}`, end = `\\end{${kind}}`;
    let at = this.src.indexOf(end, this.i);
    // A matrix inside a matrix has an end of its own.
    for (let inner = this.src.indexOf(begin, this.i); inner >= 0 && inner < at; inner = this.src.indexOf(begin, inner + 1)) at = this.src.indexOf(end, at + 1);
    if (at < 0) return;
    let body = this.src.slice(this.i, at); this.i = at + end.length;
    // Inner ones are read first and wait behind a placeholder, so their rows are not taken for rows of this one.
    const nested: string[] = [], innermost = /\\begin\{(\w+\*?)\}(?:(?!\\begin\{)[\s\S])*?\\end\{\1\}/;
    for (let m = body.match(innermost); m && nested.length < 30; m = body.match(innermost)) { const text = new Reader(m[0]).read().replace(/\n/g, '; '); body = body.slice(0, m.index) + String.fromCharCode(0xfdd0 + nested.push(text) - 1) + body.slice(m.index! + m[0].length); }
    const from = this.out.length;
    this.rows(kind, body);
    let added = this.out.slice(from);
    for (let k = nested.length - 1; k >= 0; k--) added = added.split(String.fromCharCode(0xfdd0 + k)).join(nested[k]);
    this.out = this.out.slice(0, from) + added;
  }

  private rows(kind: string, body: string) {
    if (/^(?:array|tabular)$/.test(kind)) body = body.replace(/^\s*\{[^}]*\}/, '');
    if (/matrix$|^array$/.test(kind)) {
      const rows = body.split(/\\\\(?:\[[^\]]*\])?/).map(r => r.split('&').map(c => this.sub(c)).join(', ')).filter(r => r.trim());
      this.out += kind === 'vmatrix' ? `⟬${rows.join('; ')}⟭` : `⟦${rows.join('; ')}⟧`; return;
    }
    if (kind === 'cases') {
      const lines = body.split(/\\\\(?:\[[^\]]*\])?/).map(r => r.split('&').map(c => spaced(this.sub(c).replace(/[,;]$/, ''))).join(', ')).filter(r => r.trim());
      this.out += `⦃${lines.join('; ')}⦄`; return;
    }
    const rows = new Reader(body).read().split('\n').map(r => r.trim()).filter(Boolean);
    this.out += rows.join('\n');
  }
}

/** Typed shorthand without LaTeX: sqrt(16), <=, 3 * 4, 2pi. */
function typed(s: string): string {
  for (let i = 0; i < 4; i++) s = s.replace(/(?<![\p{L}\\])(?:sqrt|SQRT|[wW]urzel)\s*\(((?:[^()\n]|\([^()\n]*\))+)\)/gu, (_m, x) => '√' + group(x.trim()));
  return s
    .replace(/<=>|<==>/g, '⇔').replace(/<-+>/g, '↔').replace(/(?<![<=!>])=+>(?!=)/g, '⇒').replace(/(?<![<-])-{1,2}>/g, '→')
    .replace(/<=(?!=)/g, '≤').replace(/>=(?!=)/g, '≥').replace(/(?<=[\p{L}\p{N})] ?)(?:!=|=\/=)(?= ?[\p{L}\p{N}(\-−√])/gu, '≠').replace(/~=|=~/g, '≈').replace(/\+\/-|\+-(?=\s?[\d√(])/g, '±')
    .replace(/(?<=\d ?|[·×*=+(/⁄√] ?)pi(?![\p{L}])/giu, 'π').replace(/(?<![\p{L}])pi(?= ?[·×/^²*])/gu, 'π')
    .replace(/(?<![\p{L}\p{N}*])\p{L}(?: ?\* ?\p{L}){2,}(?![\p{L}*])/gu, m => m.replace(/\*/g, '·')) // V = a*b*c
    .replace(/(?<=[\p{N})π] ?)\*(?= ?[\d(π√])|(?<=[\dπ] ?)\*(?= ?\p{L}(?![\p{L}*]))|(?<=(?:^|[^\p{L}*])\p{L} ?)\*(?= ?(?:\p{L}(?![\p{L}*])|[\d(π√]))/gmu, '·');
}

/** f(t)=a·eᵏᵗ → f(t) = a·eᵏᵗ: room around =, ≈, ≤ … outside brackets, where a long line may also be broken. */
function spaced(s: string): string {
  let depth = 0, out = '';
  for (const c of s) {
    if (/[([⟦⟬⦃]/.test(c)) depth++; else if (/[)\]⟧⟭⦄]/.test(c)) depth = Math.max(0, depth - 1);
    out += !depth && /[=≈≠≤≥<>⇒⇐⇔→←↔↦⇌≡≙]/.test(c) ? ` ${c} ` : c;
  }
  // =^(!) and →^(Δ): the sign with something written above it stays one piece.
  return out.replace(/ ([\^_]\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\))/g, (m, a, at) => /[=≈≠≤≥⇒⇔→←↔⇌≡]$/.test(out.slice(0, at)) ? a + ' ' : m).replace(/ {2,}/g, ' ').trim();
}

/** Typed fractions in a line that is math: x = (a+b)/2 gets a fraction bar, "km/h" or "1/2 Liter" do not. */
function typedFractions(line: string): string {
  // (x+1)/(x-1) is a fraction even without an equals sign.
  const term = '\\([^()\\n]*[-+·*−][^()\\n]*\\)', alone = new RegExp(`${term}\\s?/|/\\s?${term}`).test(line) && !/\p{L}{4,}/u.test(line);
  if (!/\//.test(line) || !(alone || /[=≈√²³^⁄≤≥]/.test(line))) return line;
  const S = SCRIPT_CHARS, group1 = '\\((?:[^()]|\\((?:[^()]|\\([^()]*\\))*\\))*\\)', caret = `(?:\\^(?:${group1}|\\p{N}+|\\p{L}))?`;
  const operand = `(?:\\p{L}{0,3}'?${group1}|√(?:${group1}|\\p{N}+|\\p{L})|\\p{N}+(?:[.,]\\p{N}+)?|\\p{L}(?!\\p{L}))${S}${caret}`;
  return line.replace(new RegExp(`(?<!\\^\\()(?<![\\p{L}\\p{N}/.,√^_)])(${operand})\\s?/\\s?(${operand})(?![\\p{L}\\p{N}/(])`, 'gu'), (_m, a, b) => `${group(a)}⁄${group(b)}`);
}

/** H2O, CO2, H2SO4 …: the substances of school chemistry, typed without lowered digits. */
const SUBSTANCES = /(?<![\p{L}\p{N}_.-])(?:H2O2?|CO2|H2SO[34]|H2CO3|HNO3|H3PO4|CH4|C2H[246]|C3H8|C4H10|C2H5OH|CH3OH|CH3COOH|C6H12O6|NH[34]|NO[23]|N2O4?|SO[23]|O[23]|N2|Cl2|CaCO3|CaCl2|Ca\(OH\)2|Na2CO3|NaHCO3|Na2SO4|MgCl2|MgSO4|CuSO4|CuCl2|Fe2O3|Fe3O4|FeCl[23]|Al2O3|AlCl3|SiO2|MnO2|KMnO4|KNO3|AgNO3)(?![\p{L}\p{N}_])/gu;
const plain = (s: string) => typed(new Reader(s.replace(/\^([\p{L}\p{N}])\^([\p{L}\p{N}]+)/gu, '^($1^$2)'), true).read())
  .replace(SUBSTANCES, m => m.replace(/\d+/g, d => [...d].map(c => SUB[c]).join('')))
  .split('\n').map(l => typedFractions(/[=≈⇒∨]/.test(l) ? l.replace(/(?<![\p{L}\p{N}._/-])([xy])([0-4])(?![\p{L}\p{N}_])/gu, (_m, x, n) => x + SUB[n]) : l)).join('\n');
const formula = (s: string) => new Reader(s.trim()).read().split('\n').map(l => spaced(l).replace(/[ \t]+/g, ' ').trim()).filter(Boolean).join('\n')
  .replace(/(?<=\S)([·×]) (?=\S)/g, '$1') // a\cdot e: the space only ends the command
  .replace(/(?<=[\p{L}\p{N})])∘(?=$|[\s,.;)])/gu, '°')
  .replace(/([∂∇¬]) (?=[\p{L}(])/gu, '$1')
  // "[ ln(x) ]", "( ⟦…⟧ )" from \left( \begin{array}: no room inside the brackets, no brackets twice.
  .replace(/([([⟨⌊⌈]) +(?=\S)/g, '$1').replace(/(?<=[^\s=∈,;:→]) +([)\]⟩⌋⌉])/g, '$1')
  .replace(/(?<![√^_▭‾⏟⏞⁄])\((⟦[^⟦⟧]*⟧)\)(?!⁄)|\[(⟦[^⟦⟧]*⟧)\]/g, (_m, a, b) => a ?? b).replace(/\|\s*⟦([^⟦⟧]*)⟧\s*\|/g, '⟬$1⟭').replace(/\{\s*⟦([^⟦⟧]*)⟧(?!\s*\})/g, '⦃$1⦄');
const TEX = /\\[a-zA-Z]+|[\^_]/;

export function mathText(text: string): string {
  if (!/[\\$^_*<>=/~]|sqrt|wurzel|[+\d(]\s?-|pi|[A-Za-z)]\d/i.test(text)) return text;
  // Finished pieces wait behind private-use characters, so later steps do not touch them again.
  const done: string[] = [], keep = (s: string) => String.fromCharCode(0xe000 + done.push(s) - 1);
  const block = (s: string) => keep(formula(s));
  let s = text.replace(/[\ue000-\uf8ff]/g, '');
  s = s.replace(/^[ \t]*```[\s\S]*?^[ \t]*```[ \t]*$|`[^`\n]+`|https?:\/\/\S+/gm, m => done.length < 6000 ? keep(m) : m)
    .replace(/\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)/g, (m, a, b, c) => done.length < 6000 ? block(a ?? b ?? c) : m)
    // $…$, but not two prices in one sentence ("5 $ und 10 $", "$5 bis $10").
    .replace(/(?<![\\$])\$([^$\n]+?)\$(?!\d)/g, (m, a) => done.length < 6000 && ((!/^\s|\s$/.test(a) && !/^\d[\d.,]*\s+\p{L}{2,}/u.test(a)) || TEX.test(a)) ? block(a) : m)
    .replace(/\\begin\{(\w+\*?)\}[\s\S]+?\\end\{\1\}/g, m => done.length < 6000 ? block(m) : m)
    // Copied from the page the backslashes of \[ … \] and \( … \) are gone: "[" and "]" stand alone.
    .replace(/^[ \t]*\[[ \t]*\n([^[\]]*?(?:\[[^[\]]*\][^[\]]*?)*)\n[ \t]*\][ \t]*$/gm, (m, a) => done.length < 6000 && /[\\^_=]/.test(a) ? block(a) : m)
    .replace(/^[ \t]*\[[ \t]+(.+?)[ \t]+\][ \t]*$/gm, (m, a) => done.length < 6000 && TEX.test(a) ? block(a) : m)
    .replace(/(^|[\p{L}:;,.] )\( ([^\n]+?) \)/gmu, (m, before, a) => done.length < 6000 && TEX.test(a) ? before + block(a) : m);
  s = plain(s);
  return s.replace(/[\ue000-\uf8ff]/g, c => done[c.charCodeAt(0) - 0xe000] ?? '');
}

/**
 * Text of a selection copied from an AI chat's web page. Its plain text repeats every formula in pieces
 * ("x2x^2x2"), but the HTML still holds the LaTeX source. Returns null when there is no such source.
 */
export function mathFromHtml(html: string): string | null {
  if (!/application\/x-tex/.test(html)) return null;
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('annotation[encoding="application/x-tex"]').forEach(a => {
    const box = a.closest('.katex-display') || a.closest('.katex') || a.closest('math'), tex = a.textContent || '';
    box?.replaceWith(a.closest('.katex-display, math[display="block"]') ? `\n$$${tex}$$\n` : `$${tex}$`);
  });
  const walk = (n: Node): string => {
    if (n.nodeType === 3) return (n.textContent || '').includes('$') ? n.textContent! : (n.textContent || '').replace(/\s+/g, ' ');
    if (n.nodeType !== 1 || /^(STYLE|SCRIPT|BUTTON|SVG|META)$/i.test((n as Element).tagName)) return '';
    const el = n as Element, inner = [...el.childNodes].map(walk).join('');
    switch (el.tagName) {
      case 'BR': return '\n';
      case 'LI': { const list = el.parentElement, i = list ? [...list.children].indexOf(el) + Number(list.getAttribute('start') || 1) : 1; return `\n${list?.tagName === 'OL' ? `${i}.` : '-'} ${inner.trim()}\n`; }
      case 'TR': return `\n| ${[...el.children].map(c => walk(c).trim()).join(' | ')} |`;
      case 'P': case 'DIV': case 'UL': case 'OL': case 'TABLE': case 'BLOCKQUOTE': case 'H1': case 'H2': case 'H3': case 'H4': return `\n${inner}\n${/^(P|H\d|TABLE)$/.test(el.tagName) && el.parentElement?.tagName !== 'LI' ? '\n' : ''}`;
      default: return inner;
    }
  };
  return walk(doc.body).replace(/\n{2,}(?=(?:-|\d+\.) )/g, m => m.length > 2 ? '\n\n' : '\n').replace(/[ \t]+\n/g, '\n').replace(/\n[ \t]+/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * onPaste for text fields: formulas arrive as real signs. Returns true when something was converted.
 * insertText keeps "Rückgängig" of the keyboard working and tells React about the new text.
 */
export function pasteMath(e: { clipboardData: DataTransfer; currentTarget: HTMLTextAreaElement; preventDefault(): void }): boolean {
  const raw = e.clipboardData.getData('text/plain'), html = e.clipboardData.getData('text/html');
  const source = /\\[a-zA-Z([]|\$/.test(raw) ? raw : mathFromHtml(html) ?? raw, text = mathText(source);
  const el = e.currentTarget, room = el.maxLength > 0 ? el.maxLength - el.value.length + (el.selectionEnd - el.selectionStart) : Infinity;
  if (!text || text === raw || text.length > room) return false;
  e.preventDefault();
  if (document.execCommand?.('insertText', false, text)) return true;
  // No insertText (rare): set the value and let React see it.
  const start = el.selectionStart, value = el.value.slice(0, start) + text + el.value.slice(el.selectionEnd);
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(el, value);
  el.setSelectionRange(start + text.length, start + text.length);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
}

/** For reading on screen (answers, analysis): without the signs that only the handwriting layout turns into a box or a matrix. */
export function mathReadable(text: string): string {
  let out = mathText(text);
  for (let i = out.indexOf('▭('); i >= 0; i = out.indexOf('▭(', i)) {
    let depth = 0, end = i + 1;
    for (; end < out.length; end++) { if (out[end] === '(') depth++; else if (out[end] === ')' && !--depth) break; }
    out = out.slice(0, i) + out.slice(i + 2, end) + out.slice(end + 1);
  }
  out = out.replace(/‾\(([^()]*(?:\([^()]*\)[^()]*)*)\)/g, (_, m) => [...m].map(c => c === ' ' ? c : c + '\u0305').join(''))
    .replace(/[⏟⏞]\(([^()]*(?:\([^()]*\)[^()]*)*)\)(?:[_^]\(([^()]*)\))?/g, (_, m, l) => l ? `${m} (${l})` : m);
  return out.replace(/⟦([^⟦⟧]*)⟧/g, (_, m) => `(${m.replace(/;\s+/g, ' | ')})`).replace(/⟬([^⟬⟭]*)⟭/g, (_, m) => `|${m}|`).replace(/⦃([^⦃⦄]*)⦄/g, '{ $1')
    .replace(/(?<!\d)⁄|⁄(?!\d)/g, '/');
}
