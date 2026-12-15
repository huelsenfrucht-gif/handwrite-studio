import { useSyncExternalStore } from 'react';

/**
 * Coins: a simple account. One ad watched by choice (Google allows rewarded ads only when chosen freely)
 * adds one coin; before an action that would show an ad, one coin is used instead. No limit, no streaks:
 * people top up whenever they like (for example at home) and spend later (for example in class).
 * Kept on the device only (localStorage `hs-coins`, `hs-coin-stats`), not in backups.
 */
const KEY = 'hs-coins', STATS = 'hs-coin-stats';
/** Only a guard against broken values; nobody reaches it by watching ads. */
const LIMIT = 9999;
const listeners = new Set<() => void>();
let enabled = false;

export type CoinStats = { total: number; spent: number };
const EMPTY: CoinStats = { total: 0, spent: 0 };

const read = () => { try { const n = Number(localStorage.getItem(KEY)); return Number.isFinite(n) ? Math.max(0, Math.min(LIMIT, Math.floor(n))) : 0; } catch { return 0; } };
let statsCache: { raw: string | null; value: CoinStats } = { raw: '\0', value: EMPTY };
const readStats = (): CoinStats => {
  let raw: string | null = null;
  try { raw = localStorage.getItem(STATS); } catch { /* private mode */ }
  if (raw === statsCache.raw) return statsCache.value;
  let value = EMPTY;
  try { const p = raw ? JSON.parse(raw) : null; if (p && typeof p === 'object') value = { total: Math.max(0, Number(p.total) || 0), spent: Math.max(0, Number(p.spent) || 0) }; } catch { /* broken: start fresh */ }
  statsCache = { raw, value };
  return value;
};
const notify = () => listeners.forEach(l => l());
const save = (n: number, s: CoinStats) => { try { localStorage.setItem(KEY, String(n)); localStorage.setItem(STATS, JSON.stringify(s)); } catch { /* private mode */ } notify(); };

export const coinCount = read;
export const coinStats = readStats;

/** Coins for ads watched by choice (one per ad, a bundle adds its bonus at the end); returns the new balance. */
export const addCoin = (amount = 1): number => {
  const add = Math.max(0, Math.floor(amount));
  const n = Math.min(LIMIT, read() + add), s = readStats();
  save(n, { ...s, total: s.total + add });
  return n;
};

/** The coin shop: watch several ads in a row and get more coins (a coin is always worth the same: one ad less). */
export type CoinPack = { ads: number; coins: number };
export const COIN_PACKS: CoinPack[] = [{ ads: 1, coins: 1 }, { ads: 3, coins: 5 }, { ads: 6, coins: 10 }];

/** Uses one coin if there is one; returns the coins left, or null when there was none. */
export const spendCoin = (): number | null => {
  const n = read(); if (n <= 0) return null;
  const s = readStats();
  save(n - 1, { ...s, spent: s.spent + 1 });
  return n - 1;
};

/** Whether coins can be earned here (an ad unit with rewards exists, or a test build). Set by nativeAds.ts. */
export const coinsEnabled = () => enabled;
export const setCoinsEnabled = (on: boolean) => { if (enabled !== on) { enabled = on; notify(); } };

/** Opens the coin sheet from anywhere (the app shows it, see CoinHost in CoinSheet.tsx). */
export const openCoins = () => window.dispatchEvent(new Event('hs-coins-open'));

const subscribe = (l: () => void) => {
  listeners.add(l);
  const storage = (e: StorageEvent) => { if (e.key === KEY || e.key === STATS) l(); };
  window.addEventListener('storage', storage);
  return () => { listeners.delete(l); window.removeEventListener('storage', storage); };
};
/** Calls back whenever the coins change (used to keep the Control Center „Lösen“ up to date). */
export const onCoinsChange = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

/** The current coins, what was collected and saved so far, and whether the coin feature is shown at all. */
export function useCoins() {
  const count = useSyncExternalStore(subscribe, read, () => 0);
  const stats = useSyncExternalStore(subscribe, readStats, () => EMPTY);
  const on = useSyncExternalStore(subscribe, coinsEnabled, () => false);
  return { count, stats, enabled: on };
}
