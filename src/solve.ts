import { useSyncExternalStore } from 'react';
import { coinCount, onCoinsChange, spendCoin } from './coins';
import { getLang } from './i18n';
import { HandwriteNative, hasNative } from './native';
import type { Lecture } from './lecture';

/**
 * „Lösen“ während einer Aufnahme: die letzten etwa 2 Minuten Text (kein Ton) gehen an unseren
 * Server (server/solve, Cloudflare Worker), der die zuletzt gestellte Frage findet und kurz beantwortet.
 * Kosten (vom Inhaber so gewünscht): 2 Lösungen am Tag kostenlos, danach kostet je zwei Lösungen 1 Münze
 * (bezahlt bei der ersten der beiden). Findet Lösen keine Frage, kostet es nichts. Werbung gibt es dafür nie, weil gerade aufgenommen wird.
 */
export const SOLVE = {
  /** Address of the deployed worker, e.g. https://handwritten-solve.<account>.workers.dev. Empty hides the button. */
  url: 'https://handwritten-solve.hubertus-viralcut-6cc655.workers.dev',
  /** Must match APP_KEY in server/solve/wrangler.toml. Not a secret, only keeps random callers away. */
  key: 'hw-solve-2026-7f3c9a',
  seconds: 120,
  freePerDay: 2,
  solvesPerCoin: 2,
};
const KEY = 'hs-solve', OK = 'hs-solve-ok', DEVICE = 'hs-device';
const mock = () => import.meta.env.DEV && typeof location !== 'undefined' && location.search.includes('solve');
export const solveAvailable = () => !!SOLVE.url || mock();

type Day = { day: string; used: number; paid: number };
const today = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
let cache: { raw: string | null; value: Day } = { raw: '\0', value: { day: '', used: 0, paid: 0 } };
const readDay = (): Day => {
  let raw: string | null = null;
  try { raw = localStorage.getItem(KEY); } catch { /* private mode */ }
  const key = `${raw}|${today()}`;
  if (key === cache.raw) return cache.value;
  let v: Day = { day: today(), used: 0, paid: 0 };
  try { const p = raw ? JSON.parse(raw) : null; if (p && typeof p === 'object') { const paid = Math.max(0, Math.min(SOLVE.solvesPerCoin, Number(p.paid) || 0)); v = p.day === today() ? { day: today(), used: Math.max(0, Number(p.used) || 0), paid } : { day: today(), used: 0, paid }; } } catch { /* broken: start fresh */ }
  cache = { raw: key, value: v };
  return v;
};
const listeners = new Set<() => void>();
const writeDay = (d: Day) => { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* private mode */ } listeners.forEach(l => l()); syncNative(); };

/** What the next „Lösen“ costs: free (of the daily three), already paid (second half of a coin), a coin, or nothing left. */
export type SolveCost = 'free' | 'paid' | 'coin' | 'none';
export function nextCost(coins = coinCount()): SolveCost {
  const d = readDay();
  if (d.used < SOLVE.freePerDay) return 'free';
  if (d.paid > 0) return 'paid';
  return coins > 0 ? 'coin' : 'none';
}
export const freeLeft = () => Math.max(0, SOLVE.freePerDay - readDay().used);
export const paidLeft = () => readDay().paid;

/** Books one solve after it worked (nothing is charged for a failed one). */
export function chargeSolve(cost: SolveCost) {
  const d = readDay();
  if (cost === 'coin') { if (spendCoin() === null) return false; writeDay({ ...d, used: d.used + 1, paid: SOLVE.solvesPerCoin - 1 }); return true; }
  writeDay({ ...d, used: d.used + 1, paid: cost === 'paid' ? Math.max(0, d.paid - 1) : d.paid });
  return true;
}

const subscribe = (l: () => void) => { listeners.add(l); const s = (e: StorageEvent) => { if (e.key === KEY) l(); }; window.addEventListener('storage', s); return () => { listeners.delete(l); window.removeEventListener('storage', s); }; };
export const useSolveDay = () => useSyncExternalStore(subscribe, readDay, readDay);

/** Whether the person already agreed that the last 2 minutes of text go to our server. */
export const solveAgreed = () => { try { return localStorage.getItem(OK) === '1'; } catch { return false; } };
export const agreeSolve = () => { try { localStorage.setItem(OK, '1'); } catch { /* private mode */ } syncNative(); if (hasNative()) void HandwriteNative.solveNotifications().catch(() => undefined); };

/** Only the text of roughly the last 2 minutes (whole passages that end inside that window, plus what is still being recognised). */
export function recentText(l: Pick<Lecture, 'passages' | 'volatile' | 'duration'>, seconds = SOLVE.seconds) {
  const from = Math.max(0, (l.duration || 0) - seconds);
  const parts = l.passages.filter(p => p.end >= from).map(p => p.text.trim()).filter(Boolean);
  const v = l.volatile?.trim(); if (v) parts.push(v);
  return parts.join(' ').replace(/\s+/g, ' ').trim().slice(-4500);
}

/** A random ID per device, only used by the server to limit how often one device asks per minute. */
const device = () => {
  try { let id = localStorage.getItem(DEVICE); if (!id) { id = crypto.randomUUID(); localStorage.setItem(DEVICE, id); } return id; }
  catch { return 'anon'; }
};

export type SolveItem = { question: string; answer: string };
/** Every question of the excerpt in `items` (newer server); `question`/`answer` hold one combined answer. */
export type SolveResult = { question: string; answer: string; found: boolean; items: SolveItem[] };
export type SolveError = 'offline' | 'busy' | 'slow' | 'failed';
export class SolveFailure extends Error { constructor(public kind: SolveError) { super(kind); } }

export async function askSolve(text: string, lang: string, subject?: string): Promise<SolveResult> {
  if (mock() && !SOLVE.url) {
    await new Promise(r => setTimeout(r, 1400));
    if (/keine frage/i.test(text)) return { question: '', answer: '', found: false, items: [] };
    const items = [{ question: 'Was entsteht bei der Fotosynthese aus Wasser und Kohlenstoffdioxid?', answer: 'Mit Lichtenergie entstehen Traubenzucker (Glukose) und Sauerstoff:\n6 CO₂ + 6 H₂O → C₆H₁₂O₆ + 6 O₂' }, { question: 'Wo in der Zelle läuft die Fotosynthese ab?', answer: 'In den Chloroplasten.' }];
    return { question: '', answer: items.map((x, n) => `${n + 1}. ${x.question}\n${x.answer}`).join('\n\n'), found: true, items };
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new SolveFailure('offline');
  const c = new AbortController(), timer = setTimeout(() => c.abort(), 25000);
  try {
    const res = await fetch(`${SOLVE.url.replace(/\/$/, '')}/solve`, {
      method: 'POST', signal: c.signal,
      headers: { 'content-type': 'application/json', 'x-handwritten-key': SOLVE.key, 'x-device': device() },
      body: JSON.stringify({ text, lang, subject }),
    });
    if (res.status === 429) throw new SolveFailure('slow');
    if (res.status === 503) throw new SolveFailure('busy');
    if (!res.ok) throw new SolveFailure('failed');
    const data = await res.json() as Partial<SolveResult>;
    const question = String(data.question || ''), answer = String(data.answer || '');
    const items = Array.isArray(data.items) ? data.items.filter(x => x && typeof x.answer === 'string' && x.answer.trim()).map(x => ({ question: String(x.question || ''), answer: String(x.answer) })) : [];
    return { question, answer, found: !!data.found, items: items.length ? items : answer ? [{ question, answer }] : [] };
  } catch (e) {
    if (e instanceof SolveFailure) throw e;
    throw new SolveFailure(typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'failed');
  } finally { clearTimeout(timer); }
}

/**
 * „Lösen“ in Control Center (iPad, SolveIntent in Swift) answers in the background, where this web app may be
 * asleep. So the app keeps the native side informed (server, consent, free answers, coins), and books the
 * costs of answers given there when it comes back to the front.
 */
function syncNative() {
  if (!hasNative() || !SOLVE.url) return;
  const d = readDay();
  void HandwriteNative.solveSync({ url: SOLVE.url, key: SOLVE.key, device: device(), lang: getLang(), agreed: solveAgreed(), day: d.day, used: d.used, paid: d.paid, coins: coinCount(), freePerDay: SOLVE.freePerDay, perCoin: SOLVE.solvesPerCoin }).catch(() => undefined);
}
async function takeNativeCharges() {
  if (!hasNative()) return;
  try { const { charges } = await HandwriteNative.solveTake(); for (const c of charges) if (c === 'free' || c === 'paid' || c === 'coin') chargeSolve(c); } catch { /* older build */ }
  syncNative();
}
if (typeof window !== 'undefined' && hasNative()) {
  void takeNativeCharges();
  onCoinsChange(syncNative);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void takeNativeCharges(); else syncNative(); });
}

/** Earlier answers stay on this device, so you can swipe back to them (newest last, at most 30). */
export type SolveEntry = { at: string; items: SolveItem[] };
const HISTORY = 'hs-solve-history', HISTORY_MAX = 30;
export function solveHistory(): SolveEntry[] {
  try { const v = JSON.parse(localStorage.getItem(HISTORY) || '[]'); return Array.isArray(v) ? v.filter(e => e && Array.isArray(e.items) && e.items.length).slice(-HISTORY_MAX) : []; } catch { return []; }
}
export function rememberSolve(items: SolveItem[]): SolveEntry[] {
  const list = [...solveHistory(), { at: new Date().toISOString(), items }].slice(-HISTORY_MAX);
  try { localStorage.setItem(HISTORY, JSON.stringify(list)); } catch { /* private mode */ }
  return list;
}
