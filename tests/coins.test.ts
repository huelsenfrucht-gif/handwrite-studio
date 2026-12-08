import { beforeEach, describe, expect, it } from 'vitest';

// Node has no localStorage: a small in-memory one is enough for the coin store.
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v); }, removeItem: (k: string) => { mem.delete(k); } };
const { addCoin, coinCount, coinStats, spendCoin } = await import('../src/coins');

describe('coins', () => {
  beforeEach(() => mem.clear());
  it('one ad gives one coin, with no small limit (an account)', () => {
    expect(coinCount()).toBe(0);
    expect(addCoin()).toBe(1);
    for (let i = 0; i < 40; i++) addCoin();
    expect(coinCount()).toBe(41);
    expect(coinStats().total).toBe(41);
  });
  it('spends one coin per action and reports when none is left', () => {
    addCoin(); addCoin();
    expect(spendCoin()).toBe(1);
    expect(spendCoin()).toBe(0);
    expect(spendCoin()).toBeNull();
    expect(coinCount()).toBe(0);
    expect(coinStats().spent).toBe(2);
  });
  it('ignores broken stored values', () => {
    mem.set('hs-coins', 'abc'); expect(coinCount()).toBe(0);
    mem.set('hs-coins', '-4'); expect(coinCount()).toBe(0);
    mem.set('hs-coins', '1e9'); expect(coinCount()).toBe(9999);
    mem.set('hs-coin-stats', '{broken'); expect(coinStats()).toEqual({ total: 0, spent: 0 });
  });
});
