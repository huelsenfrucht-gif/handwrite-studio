import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Copy, Lightbulb, PenLine, RotateCw, X } from 'lucide-react';
import { Mascot } from './Mascot';
import { CoinIcon } from './CoinSheet';
import { useCoins } from './coins';
import { copyText, type Lecture } from './lecture';
import { mathReadable, mathText } from './mathText';
import { success, tap } from './haptics';
import { getLang, locale, t } from './i18n';
import { agreeSolve, askSolve, chargeSolve, nextCost, recentText, rememberSolve, SOLVE, solveAgreed, SolveFailure, solveHistory, useSolveDay, type SolveEntry, type SolveResult } from './solve';

type View = { kind: 'consent' } | { kind: 'loading' } | { kind: 'result'; r: SolveResult } | { kind: 'message'; text: string; retry?: boolean };
const asResult = (e: SolveEntry): SolveResult => ({ question: '', answer: '', found: true, items: e.items });

/** What the next „Lösen“ costs, in one short line. */
function CostLine() {
  const { count } = useCoins(), day = useSolveDay(), cost = nextCost(count);
  const free = Math.max(0, SOLVE.freePerDay - day.used);
  return <p className="solve-cost">{cost === 'free' ? (free === 1 ? t('Heute noch 1 Lösung kostenlos') : t('Heute noch {n} Lösungen kostenlos', { n: free }))
    : cost === 'paid' ? t('Die nächste Lösung ist schon bezahlt')
    : cost === 'coin' ? <><CoinIcon size={15} />{t('Nächste Lösung: 1 Münze')}</>
    : t('Heute keine kostenlosen Lösungen mehr')}</p>;
}

/** Bottom row: costs (and a short hint) on the left, buttons on the right – always both sides filled. */
function Foot({ hint, children }: { hint?: string; children: ReactNode }) {
  return <div className="solve-foot"><div className="solve-foot-info"><CostLine />{hint && <span className="solve-small">{hint}</span>}</div><div className="solve-actions">{children}</div></div>;
}

/** The small panel under the recording bar: finds the last question of the lesson and answers it. */
export function SolvePanel({ live, subject, ask, onClose }: { live: Lecture; subject?: string; ask: number; onClose: () => void }) {
  const [view, setView] = useState<View>(() => solveAgreed() ? { kind: 'loading' } : { kind: 'consent' });
  const [copied, setCopied] = useState(false);
  // Earlier answers: swipe left/right (or the arrows) to look at them; index into the saved list, null = current view.
  const [history, setHistory] = useState(solveHistory), [at, setAt] = useState<number | null>(null);
  const shown: View = at !== null && history[at] ? { kind: 'result', r: asResult(history[at]) } : view;
  const last = view.kind === 'result' ? history.length - 1 : history.length, pos = at ?? last;
  const go = (step: number) => { const next = pos + step; if (next < 0 || next > last) return; tap(); setCopied(false); setAt(next === last ? null : next); };
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const liveRef = useRef(live); liveRef.current = live;
  const busy = useRef(false);
  const run = async () => {
    if (busy.current) return;
    const text = recentText(liveRef.current);
    if (text.length < 12) { setView({ kind: 'message', text: t('In den letzten 2 Minuten wurde noch nichts erkannt.') }); return; }
    const cost = nextCost();
    if (cost === 'none') { setView({ kind: 'message', text: t('Die kostenlose Lösung für heute ist aufgebraucht und du hast keine Münzen. Münzen sammelst du nach der Aufnahme in deinem Münzkonto.') }); return; }
    busy.current = true; setAt(null); setView({ kind: 'loading' }); setCopied(false);
    try {
      const r = await askSolve(text, getLang(), subject);
      if (!r.found || !r.items.length) { setView({ kind: 'message', text: t('In den letzten 2 Minuten wurde keine klare Frage gestellt.'), retry: true }); return; }
      chargeSolve(cost); success();
      const items = r.items.map(x => ({ question: mathText(x.question), answer: mathText(x.answer) }));
      setHistory(rememberSolve(items)); setAt(null);
      setView({ kind: 'result', r: { ...r, items } });
    } catch (e) {
      const kind = e instanceof SolveFailure ? e.kind : 'failed';
      setView({ kind: 'message', retry: true, text: kind === 'offline' ? t('Keine Internetverbindung. Lösen braucht Internet.') : kind === 'busy' ? t('Gerade lösen sehr viele gleichzeitig. Versuch es in ein paar Minuten noch einmal.') : kind === 'slow' ? t('Kurz warten, dann noch einmal versuchen.') : t('Das hat nicht geklappt. Versuch es noch einmal.') });
    } finally { busy.current = false; }
  };
  // Opening the panel and every further tap on „Lösen“ answers the newest question (closing is the X).
  useEffect(() => { if (solveAgreed()) void run(); }, [ask]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key); }, [onClose]);
  // Opens the answer as a new document and writes it in the own handwriting (like any other text: coin or ad first).
  // All questions with their answers, one after another (for copying and for the handwriting document).
  const asText = (r: SolveResult) => r.items.map(x => x.question ? `${x.question}\n${x.answer}` : x.answer).join('\n\n');
  const write = (r: SolveResult) => { tap(); const title = r.items.length === 1 ? r.items[0].question : ''; window.dispatchEvent(new CustomEvent('hs-solve-write', { detail: { title: title || t('Lösungen'), text: asText(r) } })); onClose(); };
  const copy = async (r: SolveResult) => { if (await copyText(mathReadable(r.items.length === 1 ? r.items[0].answer : asText(r)))) { tap(); setCopied(true); } };
  return <div className="solve-panel" role="dialog" aria-label={t('Lösen')}>
    <div className="solve-head">
      <span className="solve-title"><Lightbulb size={17} />{t('Lösen')}</span>
      {history.length > 0 && view.kind !== 'consent' && (() => { const when = history[pos]?.at; return <span className="solve-nav">
        <button className="icon-button" aria-label={t('Ältere Lösung')} disabled={pos <= 0} onClick={() => go(-1)}><ChevronLeft size={18} /></button>
        <span>{pos < history.length ? `${pos + 1} / ${history.length}` : t('Neu')}{pos < history.length && when ? <small>{new Date(when).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })}</small> : null}</span>
        <button className="icon-button" aria-label={t('Neuere Lösung')} disabled={pos >= last} onClick={() => go(1)}><ChevronRight size={18} /></button>
      </span>; })()}
      <button className="icon-button" aria-label={t('Schließen')} onClick={onClose}><X size={18} /></button>
    </div>
    {shown.kind === 'consent' && <><div className="solve-body">
      <div className="solve-intro"><Mascot mood="happy" size={56} /><p className="solve-lead">{t('Lösen findet die Fragen aus dem Unterricht und schlägt zu jeder eine kurze Antwort vor.')}</p></div>
      <p className="solve-small">{t('Dafür geht nur der Text der letzten 2 Minuten (kein Ton) an unseren Server und wird dort von einer KI beantwortet. Gespeichert wird nichts. Die Antwort kann falsch sein – prüf sie selbst.')}</p>
    </div>
    <Foot><button className="button" onClick={onClose}>{t('Abbrechen')}</button><button className="button primary" onClick={() => { agreeSolve(); void run(); }}>{t('Verstanden, lösen')}</button></Foot></>}
    {shown.kind === 'loading' && <div className="solve-body solve-wait"><Mascot mood="think" size={56} /><p>{t('Klecks sucht die Fragen …')}</p></div>}
    {shown.kind === 'message' && <><div className="solve-body"><div className="solve-intro"><Mascot mood="sleep" size={48} /><p className="solve-lead">{shown.text}</p></div></div>
      <Foot>{shown.retry ? <button className="button" onClick={() => void run()}><RotateCw size={15} />{t('Noch einmal')}</button> : <button className="button" onClick={onClose}>{t('Schließen')}</button>}</Foot></>}
    {shown.kind === 'result' && <><div className="solve-body solve-result"
      onTouchStart={e => { const p = e.touches[0]; swipe.current = { x: p.clientX, y: p.clientY }; }}
      onTouchEnd={e => { const s0 = swipe.current; swipe.current = null; if (!s0) return; const p = e.changedTouches[0], dx = p.clientX - s0.x, dy = p.clientY - s0.y; if (Math.abs(dx) > 60 && Math.abs(dy) < 50) go(dx > 0 ? -1 : 1); }}>
      {shown.r.items.map((x, n) => <div className="solve-item" key={n}>
        {x.question && <p className="solve-question">{shown.r.items.length > 1 && <b>{n + 1}. </b>}{x.question}</p>}
        <p className="solve-answer">{mathReadable(x.answer)}</p>
      </div>)}
    </div>
    <Foot hint={t('KI-Vorschlag – kann falsch sein.')}><button className="button" onClick={() => void copy(shown.r)}><Copy size={15} />{copied ? t('Kopiert') : t('Kopieren')}</button><button className="button primary" onClick={() => write(shown.r)}><PenLine size={15} />{t('In Handschrift')}</button></Foot></>}
  </div>;
}
