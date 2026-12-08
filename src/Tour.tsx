import { Mascot } from './Mascot';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, X } from 'lucide-react';
import { tap } from './haptics';
import { t } from './i18n';

/**
 * Guided tour through the real app: one element at a time is lit up, everything else is dimmed.
 * Steps with `click` go on when the student taps the lit element (or „Weiter“, which taps it for them).
 */
export type TourStep = {
  id: string;
  /** CSS selector of the element to light up; none = a card in the middle. */
  target?: string;
  title: string;
  text: ReactNode;
  /** The lit element does something (opens a page …): tapping it goes to the next step. */
  click?: boolean;
  /** The lit element can be used (e.g. typing into the text box) without going on. */
  interactive?: boolean;
  /** Runs when the step starts (e.g. opens the right page). */
  enter?: () => void;
  /** When the element to tap is not on screen (e.g. a folded sidebar): what „Weiter“ does instead. */
  fallback?: () => void;
  /** Own buttons instead of „Weiter“ (the welcome card). */
  actions?: ReactNode;
  /** Small extra under the text. */
  extra?: ReactNode;
};

type Rect = { x: number; y: number; w: number; h: number };
const scroller = (el: HTMLElement) => {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight + 1) return p;
  }
  return null;
};
const PAD = 8;

/** `required`: the first start. The tour cannot be closed early (no ✕, no Escape); from „Hilfe“ it can. */
export function Tour({ steps, index, onIndex, onClose, required }: { steps: TourStep[]; index: number; onIndex: (i: number) => void; onClose: () => void; required?: boolean }) {
  const step = steps[index];
  const [rect, setRect] = useState<Rect | null>(null);
  const [missing, setMissing] = useState(false);
  const card = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const entered = useRef(-1);
  const go = (i: number) => { if (i >= steps.length) { onClose(); return; } if (i >= 0) { tap(); onIndex(i); } };

  // Start the step (open the right page), then find its element and follow it while the page moves.
  useEffect(() => {
    if (entered.current !== index) { entered.current = index; step.enter?.(); }
    setRect(null); setMissing(false);
    if (!step.target) return;
    let alive = true, tries = 0, raf = 0, scrolled = false;
    const measure = () => {
      if (!alive) return;
      const el = document.querySelector<HTMLElement>(step.target!);
      const full = el?.getBoundingClientRect();
      // A tall element inside a scrolling panel is only lit where it can be seen (not over the bar above it).
      const box = el && full ? scroller(el)?.getBoundingClientRect() : undefined;
      const r = full && box ? (() => { const top = Math.max(full.top, box.top), bottom = Math.min(full.bottom, box.bottom); return { left: full.left, top, width: full.width, height: Math.max(0, bottom - top), bottom }; })() : full;
      // Only scroll panels that scroll anyway (never the fixed page frame), and only when the element sits at an edge or out of view.
      if (el && full && full.width > 0 && full.height > 0 && !scrolled) {
        scrolled = true;
        // After this render, so a panel that opens with the step (settings) is already listening.
        setTimeout(() => window.dispatchEvent(new CustomEvent('hs-tour-focus', { detail: el })), 0);
        if (box && (full.top < box.top + 16 || full.bottom > box.bottom - 48)) el.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
      }
      if (el && r && r.width > 0 && r.height > 0) {
        setRect(prev => prev && Math.abs(prev.x - r.left) < .5 && Math.abs(prev.y - r.top) < .5 && Math.abs(prev.w - r.width) < .5 && Math.abs(prev.h - r.height) < .5 ? prev : { x: r.left, y: r.top, w: r.width, h: r.height });
        tries = 1;
      } else if (++tries > 30) setMissing(true);
      raf = requestAnimationFrame(() => setTimeout(measure, tries > 1 ? 120 : 30));
    };
    measure();
    return () => { alive = false; cancelAnimationFrame(raf); };
  }, [index]); // eslint-disable-line react-hooks/exhaustive-deps

  // Tapping the lit element itself goes on (after the app has handled the tap).
  useEffect(() => {
    if (!step.click || !step.target) return;
    const onTap = (e: Event) => { const el = document.querySelector(step.target!); if (el && e.target instanceof Node && el.contains(e.target)) setTimeout(() => go(index + 1), 60); };
    document.addEventListener('click', onTap, true);
    return () => document.removeEventListener('click', onTap, true);
  }, [index]); // eslint-disable-line react-hooks/exhaustive-deps

  // Messages („Gespeichert“ …) stay below the tour, so they never cover its card.
  useEffect(() => { document.documentElement.classList.add('touring'); return () => document.documentElement.classList.remove('touring'); }, []);

  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !required) onClose(); };
    window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key);
  }, [onClose, required]);

  // The card sits next to the lit element, wherever there is room, and always on screen.
  useLayoutEffect(() => {
    const el = card.current; if (!el) return;
    const vw = innerWidth, vh = innerHeight, m = 14, cw = el.offsetWidth, ch = el.offsetHeight;
    if (!rect) { setPos({ left: (vw - cw) / 2, top: (vh - ch) / 2 }); return; }
    const r = { left: rect.x - PAD, top: rect.y - PAD, right: rect.x + rect.w + PAD, bottom: rect.y + rect.h + PAD };
    const clampX = (x: number) => Math.max(m, Math.min(vw - cw - m, x)), clampY = (y: number) => Math.max(m, Math.min(vh - ch - m, y));
    let p: { left: number; top: number };
    if (vw - r.right >= cw + 2 * m) p = { left: r.right + m, top: clampY(rect.y + rect.h / 2 - ch / 2) };
    else if (r.left >= cw + 2 * m) p = { left: r.left - cw - m, top: clampY(rect.y + rect.h / 2 - ch / 2) };
    else if (vh - r.bottom >= ch + 2 * m) p = { left: clampX(rect.x + rect.w / 2 - cw / 2), top: r.bottom + m };
    else if (r.top >= ch + 2 * m) p = { left: clampX(rect.x + rect.w / 2 - cw / 2), top: r.top - ch - m };
    else p = { left: clampX(vw - cw - m), top: clampY(vh - ch - m) };
    setPos(p);
  }, [rect, index, missing]);

  const hole = step.target && rect ? { x: rect.x - PAD, y: rect.y - PAD, w: rect.w + 2 * PAD, h: rect.h + 2 * PAD } : null;
  const waiting = !!step.target && !rect && !missing;
  const last = index === steps.length - 1;
  const doIt = () => { const el = step.target ? document.querySelector<HTMLElement>(step.target) : null; if (step.click && el) el.click(); else { step.fallback?.(); go(index + 1); } };
  return <div className="tour" role="dialog" aria-modal="true" aria-labelledby="tour-title">
    {hole ? <>
      <div className="tour-dim" style={{ left: 0, top: 0, right: 0, height: Math.max(0, hole.y) }} />
      <div className="tour-dim" style={{ left: 0, top: hole.y, width: Math.max(0, hole.x), height: hole.h }} />
      <div className="tour-dim" style={{ left: hole.x + hole.w, top: hole.y, right: 0, height: hole.h }} />
      <div className="tour-dim" style={{ left: 0, top: hole.y + hole.h, right: 0, bottom: 0 }} />
      <div className={`tour-ring ${step.click ? 'pulse' : ''}`} style={{ left: hole.x, top: hole.y, width: hole.w, height: hole.h }} />
      {/* Without a tap target, the lit element is only shown, not used. */}
      {!step.click && !step.interactive && <div className="tour-block" style={{ left: hole.x, top: hole.y, width: hole.w, height: hole.h }} />}
    </> : <div className="tour-dim full" />}
    <div ref={card} className={`tour-card ${waiting ? 'waiting' : ''} ${!hole ? 'center' : ''}`} style={pos ? { left: pos.left, top: pos.top } : { visibility: 'hidden' }}>
      <div className="tour-card-head"><Mascot size={34} mood={index === steps.length - 1 ? 'cheer' : 'happy'} /><span className="tour-count">{index + 1} / {steps.length}</span>{!required && <button className="tour-close" onClick={onClose} aria-label={t('Einführung beenden')}><X size={18} /></button>}</div>
      <h2 id="tour-title">{step.title}</h2>
      <div className="tour-text">{step.text}</div>
      {step.extra}
      <div className="tour-actions">{step.actions || <>
        {index > 0 && <button className="tour-back" onClick={() => go(index - 1)} aria-label={t('Zurück')}><ArrowLeft size={18} /></button>}
        {step.click && <span className="tour-hint">{t('Tippe auf das Markierte')}</span>}
        <button className="tour-next" onClick={doIt}>{last ? t('Fertig') : t('Weiter')}{!last && <ArrowRight size={17} />}</button>
      </>}</div>
    </div>
  </div>;
}
