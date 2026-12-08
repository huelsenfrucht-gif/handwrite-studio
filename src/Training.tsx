import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { success, tap } from './haptics';
import { ArrowLeft, ArrowRight, Check, CircleCheck, PenLine, RotateCcw, Sparkles, Trash2, X } from 'lucide-react';
import { GuideLines, GuideText } from './Guide';
import { hasOwnGlyph, isPunctuation, normalise, normaliseOnLines, pathData, smooth, type Glyph, type Point, type Profile, type Stroke } from './model';
import { t } from './i18n';

const BASIC = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
const SIGNS = '0123456789.,!?:-()äöüßÄÖÜ';
/** After the pen is lifted for this long, the letter is saved and the next one comes. */
const AUTO_MS = 1600;
const W = 600, H = 250;

type Props = {
  profile: Profile;
  onSave: (char: string, g: Glyph) => void;
  onRemove: (char: string, g: Glyph) => void;
  onClose: () => void;
  /** Stufe 2: digits, signs and umlauts instead of a–z/A–Z. */
  chars?: string;
  /** Improve: every character of Stufe 1 and 2, tap one, look at its versions, delete or add. Nothing jumps on. */
  mode?: 'learn' | 'improve';
  start?: string;
};

const pens = (p: Profile, c: string) => (p.glyphs[c] || []).filter(g => g.source === 'pen');

/** One letter in the writer's own handwriting (the newest version), small. */
export function GlyphMark({ glyph, className }: { glyph: Glyph; className?: string }) {
  const w = Math.max(20, glyph.advance + 6);
  return <svg className={className} viewBox={`-3 -8 ${w} 124`} aria-hidden="true"><g fill="none" stroke="currentColor" strokeWidth={4.2} strokeLinecap="round" strokeLinejoin="round">{glyph.strokes.map((s, i) => <path key={i} d={pathData(s)} />)}</g></svg>;
}

/**
 * Stufe 1 (a–z, A–Z), Stufe 2 (digits and signs) and „Buchstaben verbessern“.
 * One screen, nothing to scroll: write the letter, lift the pen – it is saved and the next one comes.
 * Everything is saved right away; „Fertig“ only closes.
 */
export function Training({ profile, onSave, onRemove, onClose, chars, mode = 'learn', start }: Props) {
  const improve = mode === 'improve', signs = !!chars && !improve;
  const SET = improve ? BASIC + SIGNS : chars || BASIC;
  const firstMissing = () => Array.from(SET).find(c => !hasOwnGlyph(profile, c)) || SET[0];
  const [char, setChar] = useState(() => start && SET.includes(start) ? start : improve ? SET[0] : firstMissing());
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [writing, setWriting] = useState(false);
  const [message, setMessage] = useState('');
  const [touch, setTouch] = useState(false);
  // A further pass through a–z after the stage is finished (more natural variation).
  const [repeat, setRepeat] = useState(false), [pass, setPass] = useState(1);
  const [finished, setFinished] = useState(false);
  // Saves of this session, newest last: „Zurück“ takes them back one by one.
  const [history, setHistory] = useState<{ char: string; glyph: Glyph }[]>([]);
  // The auto-save countdown (0 → 1) after the pen was lifted.
  const [countdown, setCountdown] = useState<number | null>(null);
  const cur = useRef<Stroke | null>(null), livePath = useRef<SVGPathElement>(null), frame = useRef(0), timer = useRef(0), tick = useRef(0);
  const strokesRef = useRef(strokes); strokesRef.current = strokes;
  const charRef = useRef(char); charRef.current = char;

  const learned = Array.from(SET).filter(c => hasOwnGlyph(profile, c)).length;
  const missing = Array.from(SET).filter(c => !hasOwnGlyph(profile, c));
  const complete = !improve && !repeat && (finished || !missing.length);
  useEffect(() => { if (complete) success(); }, [complete]);
  useEffect(() => () => { clearTimeout(timer.current); cancelAnimationFrame(tick.current); cancelAnimationFrame(frame.current); }, []);

  const stopCountdown = () => { clearTimeout(timer.current); cancelAnimationFrame(tick.current); setCountdown(null); };
  const glyphFrom = (c: string, s: Stroke[]) => isPunctuation(c) ? normaliseOnLines(s.map(x => smooth(x)), 'pen', 144, 98) : normalise(s.map(x => smooth(x)), c, 'pen');
  /** Saves what is on the pad for this character; returns false when there is nothing to save. */
  const store = (c: string, s: Stroke[]) => {
    if (!s.some(x => x.length)) return false;
    try { const glyph = glyphFrom(c, s); onSave(c, glyph); setHistory(h => [...h, { char: c, glyph }]); return true; }
    catch (e) { setMessage((e as Error).message); return false; }
  };
  const clearPad = () => { stopCountdown(); setStrokes([]); };
  /** Where to go after `c`: the next missing one (learning), the next letter (another pass) or stay (improving). */
  const after = (c: string) => {
    const i = SET.indexOf(c);
    if (improve) return c;
    if (repeat) { const order = BASIC.slice(0, 26); const k = order.indexOf(c); return k >= 0 && k < 25 ? order[k + 1] : null; }
    const rest = Array.from(SET).filter(x => x !== c && !hasOwnGlyph(profile, x));
    return rest.find(x => SET.indexOf(x) > i) || rest[0] || null;
  };
  const commit = () => {
    const c = charRef.current, s = strokesRef.current;
    stopCountdown();
    if (!store(c, s)) return;
    tap(); setStrokes([]);
    const next = after(c);
    if (improve) { setMessage(t('Neue Version von „{c}“ gespeichert.', { c })); return; }
    if (next === null) { if (repeat) { setRepeat(false); setMessage(t('Durchlauf {n} ist gespeichert.', { n: pass })); } setFinished(true); return; }
    setChar(next); setMessage('');
  };
  const skip = () => { const next = after(char); stopCountdown(); setStrokes([]); if (next && next !== char) setChar(next); else if (!improve) { const i = SET.indexOf(char); setChar(SET[(i + 1) % SET.length]); } };
  /** Another letter from the overview: what is on the pad is saved first. */
  const jump = (c: string) => { if (c === char) return; store(char, strokes); stopCountdown(); setStrokes([]); setFinished(false); setChar(c); setMessage(''); };
  /** Back: takes back the last save of this session and writes that letter again. */
  const goBack = () => {
    stopCountdown(); setStrokes([]);
    const last = history.at(-1);
    if (last) { onRemove(last.char, last.glyph); setHistory(h => h.slice(0, -1)); setChar(last.char); setFinished(false); setMessage(t('„{c}“ noch einmal schreiben.', { c: last.char })); return; }
    const i = SET.indexOf(char); if (i > 0) setChar(SET[i - 1]);
  };
  const close = () => { store(char, strokes); stopCountdown(); onClose(); };

  // Pen input: the stroke being written goes straight into its path, the rest through React.
  const point = (e: PointerEvent<SVGSVGElement>): Point[] => {
    const el = e.currentTarget, n = e.nativeEvent, evs = typeof n.getCoalescedEvents === 'function' && n.getCoalescedEvents().length ? n.getCoalescedEvents() : [n];
    const m = el.getScreenCTM()?.inverse(); if (!m) return [];
    return evs.map(ev => { const p = el.createSVGPoint(); p.x = ev.clientX; p.y = ev.clientY; const q = p.matrixTransform(m); return { x: Math.max(0, Math.min(W, q.x)), y: Math.max(0, Math.min(H, q.y)), p: ev.pressure || .5 }; });
  };
  const add = (s: Stroke, ps: Point[]) => { for (const p of ps) { const l = s.at(-1); if (!l || Math.hypot(p.x - l.x, p.y - l.y) > .2) s.push(p); } };
  const draw = () => { if (frame.current) return; frame.current = requestAnimationFrame(() => { frame.current = 0; livePath.current?.setAttribute('d', cur.current?.length ? pathData(cur.current) : ''); }); };
  const startCountdown = () => {
    stopCountdown();
    const t0 = performance.now();
    const step = () => { const v = Math.min(1, (performance.now() - t0) / AUTO_MS); setCountdown(v); if (v < 1) tick.current = requestAnimationFrame(step); };
    tick.current = requestAnimationFrame(step);
    timer.current = window.setTimeout(commit, AUTO_MS);
  };
  const down = (e: PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0 || (e.pointerType === 'touch' && !touch)) return;
    e.preventDefault(); stopCountdown(); setMessage('');
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
    cur.current = []; add(cur.current, point(e)); draw(); setWriting(true);
  };
  const move = (e: PointerEvent<SVGSVGElement>) => { if (!cur.current) return; e.preventDefault(); add(cur.current, point(e)); draw(); };
  const up = (e: PointerEvent<SVGSVGElement>) => {
    if (!cur.current) return;
    add(cur.current, point(e)); const done = cur.current; cur.current = null;
    if (frame.current) cancelAnimationFrame(frame.current); frame.current = 0; livePath.current?.setAttribute('d', '');
    setWriting(false);
    if (done.length) { const next = [...strokesRef.current, done]; strokesRef.current = next; setStrokes(next); startCountdown(); }
  };
  const cancel = () => { cur.current = null; livePath.current?.setAttribute('d', ''); setWriting(false); };

  const done = useMemo(() => strokes.filter(s => s.length).map(s => pathData(s)), [strokes]);
  const versions = pens(profile, char);
  const total = SET.length, pct = Math.round(learned / total * 100);
  const title = improve ? t('Buchstaben verbessern') : signs ? t('Zahlen & Zeichen') : t('Grundschrift');
  const eyebrow = improve ? t('Deine Handschrift') : signs ? t('Stufe 2 von 4') : t('Stufe 1 von 4');
  const prompt = improve ? t('Tippe links auf ein Zeichen. Schreib es neu oder lösche Versionen, die dir nicht gefallen.')
    : repeat ? t('Durchlauf {n}: jeden Kleinbuchstaben noch einmal ganz natürlich.', { n: pass })
      : versions.length ? t('Schreib eine weitere Version oder lösche eine, die dir nicht gefällt.') : signs ? t('Schreibe dieses Zeichen.') : t('Schreibe diesen Buchstaben.');

  return <div className="modal-backdrop hw-backdrop"><section className="hw-sheet" role="dialog" aria-modal="true" aria-labelledby="hw-title">
    <header className="hw-head">
      <div className="hw-titles"><span className="hw-eyebrow">{eyebrow}</span><h2 id="hw-title">{title}</h2></div>
      {!improve && <div className="hw-progress" aria-label={t('{a} von {b} geschafft', { a: learned, b: total })}><span className="hw-bar"><i style={{ width: `${Math.max(2, pct)}%` }} /></span><b>{learned}/{total}</b></div>}
      <span className="hw-saved"><CircleCheck size={16} />{t('Wird automatisch gespeichert')}</span>
      <button className="hw-done" onClick={close}><Check size={17} />{t('Fertig')}</button>
    </header>
    <div className="hw-body">
      <aside className="hw-side" aria-label={t('Alle Zeichen')}>
        <p className="hw-side-note">{improve ? t('Tippe auf ein Zeichen, um es zu verbessern.') : t('Tippe auf ein Zeichen, um es (noch mal) zu schreiben. Du musst nicht alles auf einmal schaffen: Alles Geschriebene bleibt gespeichert.')}</p>
        <div className={`hw-grid ${improve ? 'wide' : ''}`}>{Array.from(SET).map(c => { const g = pens(profile, c).at(-1); return <button key={c} className={`${c === char ? 'on' : ''} ${g ? 'has' : ''}`} onClick={() => jump(c)} aria-label={t('„{c}“ schreiben', { c })} aria-current={c === char}>
          {g ? <GlyphMark glyph={g} /> : <span>{c}</span>}<small>{c}</small></button>; })}</div>
      </aside>
      <main className="hw-main">
        {complete ? <div className="hw-complete">
          <span className="hw-complete-icon"><Check size={30} /></span>
          <h3>{signs ? t('Stufe 2 geschafft.') : t('Stufe 1 geschafft. Deine Schrift ist bereit.')}</h3>
          <p>{signs ? t('Zahlen, Satzzeichen und Umlaute kommen jetzt aus deiner Schrift.') : t('Du kannst ab jetzt in deiner Handschrift schreiben. Die weiteren Stufen sind freiwillig und machen die Schrift noch echter.')}</p>
          <div className="hw-complete-actions">
            {!signs && <button className="button" onClick={() => { const next = pass + 1; setPass(next); setRepeat(true); setFinished(false); setChar('a'); setMessage(''); }}><RotateCcw size={16} />{t('Noch ein Durchlauf a–z')}</button>}
            <button className="button primary" onClick={close}>{t('Weiter')}<ArrowRight size={17} /></button>
          </div>
          <small>{t('Einzelne Buchstaben verbessern: links antippen und neu schreiben.')}</small>
        </div> : <>
          <div className="hw-prompt">
            <strong className="hw-char" aria-live="polite">{char}</strong>
            <div className="hw-prompt-text"><span>{prompt}</span>{versions.length > 0 && <small>{versions.length === 1 ? t('1 Version gespeichert') : t('{n} Versionen gespeichert', { n: versions.length })}</small>}</div>
            {versions.length > 0 && <div className="hw-versions" aria-label={t('Deine Versionen')}>{versions.map((g, i) => <span key={i} className="hw-version"><GlyphMark glyph={g} /><button aria-label={t('Version {n} löschen', { n: i + 1 })} onClick={() => { tap(); onRemove(char, g); setMessage(t('Version gelöscht.')); }}><X size={12} strokeWidth={3} /></button></span>)}</div>}
          </div>
          <div className="hw-pad-wrap">
            <svg className="training-pad hw-pad" viewBox={`0 0 ${W} ${H}`} aria-label={t('Zeichenfläche für {k}', { k: char })} onContextMenu={e => e.preventDefault()} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel}>
              <rect width={W} height={H} fill="#fffefa" />
              <GuideLines x1={25} x2={575} top={52} zone={46} /><GuideText text={char} cx={300} top={52} zone={46} />
              {!strokes.length && !writing && <text x={300} y={234} textAnchor="middle" fill="#a19e96" fontSize={11}>{touch ? t('Mit Stift oder Finger schreiben') : t('Mit dem Stift schreiben')}</text>}
              <g fill="none" stroke="#1c1d21" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">{done.map((d, i) => <path key={i} d={d} />)}<path ref={livePath} /></g>
            </svg>
          </div>
          <div className="hw-actions">
            <button className="button" onClick={goBack} disabled={!history.length && SET.indexOf(char) <= 0}><ArrowLeft size={16} />{t('Zurück')}</button>
            <button className="hw-icon" onClick={() => { stopCountdown(); setStrokes(s => s.slice(0, -1)); }} disabled={!strokes.length} aria-label={t('Letzten Strich entfernen')} title={t('Letzten Strich entfernen')}><RotateCcw size={18} /></button>
            <button className="hw-icon" onClick={clearPad} disabled={!strokes.length} aria-label={t('Alles wegradieren')} title={t('Alles wegradieren')}><Trash2 size={18} /></button>
            <button className={`hw-touch ${touch ? 'on' : ''}`} aria-pressed={touch} onClick={() => setTouch(v => !v)}><PenLine size={15} />{t('Mit Finger')}</button>
            <p role="status" className="hw-status">{message || (strokes.length ? (countdown !== null ? t('Kurz warten – wird gespeichert …') : '') : improve ? '' : touch ? t('Kurz loslassen, dann geht es von selbst weiter.') : t('Setz den Stift kurz ab, dann geht es von selbst weiter.'))}</p>
            {strokes.length ? <button className="button primary hw-next" onClick={commit} style={{ ['--p' as string]: `${Math.round((countdown || 0) * 100)}%` }}>{improve ? <><Sparkles size={16} />{t('Speichern')}</> : <>{t('Weiter')}<ArrowRight size={17} /></>}</button>
              : !improve && <button className="button hw-next" onClick={skip}>{t('Überspringen')}<ArrowRight size={16} /></button>}
          </div>
        </>}
      </main>
    </div>
  </section></div>;
}
