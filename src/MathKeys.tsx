import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { t } from './i18n';

/** Math symbols the iPad keyboard does not have (vom Inhaber gewünscht: „Mathe mit Wurzeln und so“).
 *  The demo handwriting draws all of them. */
const KEYS = ['√', '²', '³', 'π', '·', '×', '÷', '±', '≈', '≠', '≤', '≥', '½', '⅓', '¼', '¾', '°', '∞', 'Δ', 'α', 'β', 'γ', 'λ', '∑', '∫', '→', '⇒', '∠', '⊥', '∈'];

/** Inserts a symbol at the cursor of a textarea and keeps the cursor behind it. */
export function insertAt(el: HTMLTextAreaElement | null, value: string, key: string, set: (v: string) => void) {
  const start = el?.selectionStart ?? value.length, end = el?.selectionEnd ?? value.length;
  set(value.slice(0, start) + key + value.slice(end));
  requestAnimationFrame(() => { if (!el) return; el.focus(); const p = start + key.length; el.setSelectionRange(p, p); });
}

export function MathKeys({ target, value, onChange }: { target: string; value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  return <div className={`math-keys ${open ? 'open' : ''}`}>
    <button type="button" className="math-toggle" aria-expanded={open} onClick={() => setOpen(o => !o)}><span className="math-sym" aria-hidden="true">√π</span>{t('Mathe-Zeichen')}<ChevronDown size={14} className="chev" /></button>
    {open && <div className="math-grid" role="group" aria-label={t('Mathe-Zeichen')}>
      {KEYS.map(k => <button type="button" key={k} onPointerDown={e => e.preventDefault()} onClick={() => insertAt(document.getElementById(target) as HTMLTextAreaElement | null, value, k, onChange)}>{k}</button>)}
    </div>}
  </div>;
}
