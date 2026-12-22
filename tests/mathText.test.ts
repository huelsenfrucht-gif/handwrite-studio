import { describe, expect, it } from 'vitest';
import { mathReadable, mathText } from '../src/mathText';
import { layout } from '../src/engine';
import { newNote } from '../src/model';

const each = (cases: [string, string][]) => { for (const [from, to] of cases) expect(mathText(from), from).toBe(to); };

describe('mathText', () => {
  it('turns LaTeX into readable symbols', () => each([
    ['$\\pi$ steht vorne', 'π steht vorne'],
    ['\\(V=\\pi\\int_a^b f(x)^2\\,dx\\)', 'V = π∫ₐᵇ f(x)² dx'],
    ['$(e^x)^2=e^{2x}$', '(eˣ)² = e²ˣ'],
    ['Faktor $\\tfrac12$', 'Faktor 1⁄2'],
    ['$\\sqrt{x+1}$', '√(x+1)'],
    ['$\\sqrt{16} = 4$', '√16 = 4'],
    ['$\\sqrt[3]{27}$', '³√27'],
    ['$|\\vec{a}| = \\sqrt{a_1^2 + a_2^2}$', '|a\u20d7| = √(a₁² + a₂²)'],
    ['$x \\in \\mathbb{R}, x \\neq 0$', 'x ∈ ℝ, x ≠ 0'],
    ['$\\alpha + \\beta = 90^\\circ$', 'α + β = 90°'],
    ['$\\sin(30^\\circ) = \\frac{1}{2}$', 'sin(30°) = 1⁄2'],
    ['$\\log_2 8 = 3$', 'log₂ 8 = 3'],
    ['$\\lim_{x \\to \\infty} \\frac{1}{x} = 0$', 'lim_(x → ∞) 1⁄x = 0'],
    ['$\\sum_{i=1}^{n} i$', '∑_(i=1)^n i'],
    ['$3{,}5 \\cdot 2$', '3,5 · 2'],
    ['$5\\,\\text{cm}^2$', '5 cm²'],
    ['$20\\,\\%$', '20 %'],
    ['$2^{x/3}$', '2^(x/3)'],
    ['$v_{\\text{max}}$', 'vₘₐₓ'],
  ]));
  it('keeps the value of fractions', () => each([
    ['$2\\frac{2}{5}$', '2 2⁄5'],
    ['$\\frac{2}{5}x$', '2⁄5 x'],
    ['$\\frac{192}{5}\\pi$', '192⁄5 π'],
    ['$\\frac{x}{2a}$', 'x⁄(2a)'],
    ['$\\frac{3}{4} \\cdot \\frac{2}{7}$', '3⁄4 · 2⁄7'],
    ['$x_{1,2} = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}$', 'x₁,₂ = (-b ± √(b² - 4ac))⁄(2a)'],
    ['$\\frac{\\frac{a}{b}}{c}$', '(a⁄b)⁄c'],
    ['$\\left(\\frac{2}{3}\\right)^2$', '(2⁄3)²'],
  ]));
  it('writes several lines below each other', () => each([
    ['\\[\n\\begin{aligned} 2x + 3 &= 7 \\\\ 2x &= 4 \\\\[4pt] x &= 2 \\end{aligned}\n\\]', '2x + 3 = 7\n2x = 4\nx = 2'],
    ['Also:\n$$\nx = 3\n$$\nFertig', 'Also:\nx = 3\nFertig'],
  ]));
  it('understands formulas whose delimiters got lost', () => each([
    ['Lösung:\n[\nx = \\frac{3}{5}\n]', 'Lösung:\nx = 3⁄5'],
    ['Die Fläche ist ( A = \\pi r^2 ).', 'Die Fläche ist A = π r².'],
    ['Die Wurzel \\sqrt{49} ist 7', 'Die Wurzel √49 ist 7'],
    ['2x \\leq 6 \\Rightarrow x \\leq 3', '2x ≤ 6 ⇒ x ≤ 3'],
  ]));
  it('writes what a school solution contains', () => each([
    ['\\[ f(t)=\\frac{600}{1+599e^{-0,62586t}} \\]', 'f(t) = 600⁄(1+599e^(-0,62586t))'],
    ['\\[ \\lim_{t\\to\\infty}f(t)=2000 \\]', 'lim_(t→∞) f(t) = 2000'],
    ['\\[ t=-10\\ln\\left(\\frac5{11}\\right)\\approx7,88 \\]', 't = -10 ln(5⁄11) ≈ 7,88'],
    ['\\[ f(t_W)=\\frac S2 \\]', 'f(t_W) = S⁄2'],
    ['\\[ \\boxed{f(t)=10+90e^{-0,55t}} \\]', '▭(f(t) = 10+90e^(-0,55t))'],
    ['$\\begin{pmatrix} 1 \\\\ 2 \\end{pmatrix}$', '⟦1; 2⟧'],
    ['$W(4,40\\mid250)$', 'W(4,40|250)'],
  ]));
  it('knows the rarer things of school maths', () => each([
    ['$f^{(4)}(x)$', 'f⁽⁴⁾(x)'],
    ['$\\underbrace{1+2+\\dots+n}_{n \\text{ Summanden}}$', '⏟(1+2+…+n)_(n Summanden)'],
    ['$f(x) \\overset{!}{=} 0$', 'f(x) =^(!) 0'],
    ['$A \\xrightarrow{\\Delta} B$', 'A →^(Δ) B'],
    ['$5\\,\\text{cm} \\widehat{=} 10\\,\\text{km}$', '5 cm ≙ 10 km'],
    ['$\\overline{A \\cup B} = \\overline{A} \\cap \\overline{B}$', '‾(A ∪ B) = A̅ ∩ B̅'],
    ['$\\sum_{\\substack{i=1 \\\\ i \\neq j}}^{n} a_i$', '∑_(i=1, i ≠ j)^n aᵢ'],
    ['$\\left( \\begin{array}{cc} 1 & 2 \\\\ 3 & 4 \\end{array} \\right)$', '⟦1, 2; 3, 4⟧'],
    ['$\\sqrt{\\begin{pmatrix} 1 \\\\ 2 \\end{pmatrix}}$', '√(⟦1; 2⟧)'],
    ['$\\lvert x \\rvert$', '|x|'],
    ['Abgeschnitten: \\sqrt{x+1', 'Abgeschnitten: √x+1'],
  ]));
  it('lowers the digits of substances and solutions, but not of names', () => each([
    ['Wasser ist H2O, Schwefelsäure H2SO4.', 'Wasser ist H₂O, Schwefelsäure H₂SO₄.'],
    ['x1 = 3 und x2 = -5', 'x₁ = 3 und x₂ = -5'],
    ['Der BMW x1 und A4', 'Der BMW x1 und A4'],
    ['(x+1)/(x-1)', '(x+1)⁄(x-1)'],
    ['wurzel(9) = 3', '√9 = 3'],
    ['2^x^2', '2^(x²)'],
  ]));
  it('reads normally outside the handwriting', () => {
    expect(mathReadable('$\\boxed{x=\\frac{a}{b+1}}$ und $\\begin{pmatrix} 1 \\\\ 2 \\end{pmatrix}$')).toBe('x = a/(b+1) und (1 | 2)');
    expect(mathReadable('$\\frac{5}{11}$')).toBe('5⁄11');
  });
  it('understands typed shorthand', () => each([
    ['sqrt(16) + sqrt(x+1)', '√16 + √(x+1)'], ['x^2 + y^2 = r^2', 'x² + y² = r²'], ['10^-3', '10⁻³'], ['(a+b)^2', '(a+b)²'], ['x_1 und x_2', 'x₁ und x₂'],
    ['H_2O und CO_2', 'H₂O und CO₂'], ['x <= 3, y >= 4, a != b', 'x ≤ 3, y ≥ 4, a ≠ b'], ['3 * 4 = 12', '3 · 4 = 12'], ['2*x', '2·x'], ['U = 2*pi*r', 'U = 2·π·r'], ['V = a*b*c', 'V = a·b·c'], ['A -> B => C', 'A → B ⇒ C'], ['+-5', '±5'], ['2^(n+1)', '2ⁿ⁺¹'], ['x = (a+b)/2', 'x = (a+b)⁄2'], ['y = f(x)/3', 'y = (f(x))⁄3'], ['v = 100 km/h', 'v = 100 km/h'], ['e^-0,1', 'e^(-0,1)'],
  ]));
  it('leaves normal text alone', () => { for (const s of [
    'Kosten: 5 $ pro Stück', 'Es kostet $5 und $10.', 'Von 5 $ bis 10 $ Taschengeld', '**fett** und *kursiv* und _schräg_', '* Punkt eins\n* Punkt zwei', 'datei_name_neu.txt und IMG_2023.jpg', 'Schüler*innen, Klasse 7*innen', 'Der Pilot trinkt Pils. Pi mal Daumen.', '`x^2 <= 3`', '```\na_1 = b^2;\n```', 'https://de.wikipedia.org/wiki/A_b^2', 'C:\\Users\\Neu', '1/2 Liter am 3.4.', '| a | b |\n|---|---|\n| 1 | 2 |', 'Name: ____ ^^', 'Siehe [Anhang] (Seite 3)',
  ]) expect(mathText(s)).toBe(s); });
  it('gives the same text when it runs twice', () => { for (const s of ['$\\frac{2}{5}x = \\sqrt{x+1}$', '$2^{x/3}$ und $x_{1,2}$', '$\\vec{AB}$', '2*pi*r', '$f(t)=\\frac{600}{1+599e^{-0,6t}}$', '$\\boxed{t_W=\\frac{\\ln(9)}{0,5}}$']) expect(mathText(mathText(s))).toBe(mathText(s)); });
  it('only produces signs the handwriting can write', () => {
    const commands = 'alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi pi rho sigma tau upsilon phi chi psi omega Gamma Delta Theta Lambda Xi Pi Sigma Phi Psi Omega cdot times div pm mp leq geq ll gg neq approx equiv cong sim propto infty int oint sum prod partial nabla to mapsto leftarrow uparrow downarrow Rightarrow Leftarrow leftrightarrow Leftrightarrow rightleftharpoons in notin ni subset subseteq supset supseteq cap cup emptyset setminus forall exists nexists land lor neg therefore perp parallel angle circ langle rangle lfloor rfloor lceil rceil hbar ldots checkmark'.split(' ');
    const n = newNote();
    n.renderedText = mathText(commands.map(c => `$\\${c}$`).join(' ') + ' $\\mathbb{R} \\mathbb{N} \\mathbb{Z} \\mathbb{Q} \\mathbb{C} \\vec{a} \\overline{AB} \\hat{p} \\tilde{x} \\dot{x} \\ddot{x} x^{abcdefghijklmnoprstuvwxyz} x_{aehijklmnoprstuvx} \\begin{vmatrix} 1 & 2 \\\\ 3 & 4 \\end{vmatrix}$');
    expect(n.renderedText).not.toContain('$'); expect(n.renderedText).not.toMatch(/\\[a-z]/);
    expect(layout(n, []).missing).toEqual([]);
  });
});
