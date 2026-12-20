import { beforeEach, describe, expect, it } from 'vitest';

const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v); }, removeItem: (k: string) => { mem.delete(k); } };
const { canRedeem, deriveId, initInvite, normalizeCode, validCode, INVITE } = await import('../src/invite');
const { invite, MAX_PER_CODE } = await import('../server/solve/src/invite');

const kv = () => { const m = new Map<string, string>(); return { m, get: async (k: string) => m.get(k) ?? null, put: async (k: string, v: string) => { m.set(k, v); } }; };
const hex = (c: string) => c.repeat(64);

describe('Freunde einladen: app', () => {
  beforeEach(() => mem.clear());
  it('derives a stable 6-character code without look-alike letters', async () => {
    const a = await deriveId(hex('a')), b = await deriveId(hex('a')), c = await deriveId(hex('b'));
    expect(a).toEqual(b); expect(a.code).not.toBe(c.code);
    expect(validCode(a.code)).toBe(true); expect(a.code).toMatch(/^[A-HJKMNP-Z2-9]{6}$/);
    expect(a.secret).toMatch(/^[0-9a-f]{64}$/); expect(a.install).toMatch(/^[0-9a-f]{64}$/); expect(a.secret).not.toBe(a.install);
    expect(normalizeCode(' k7q-x4m ')).toBe('K7QX4M');
    expect(validCode('K7QX4O')).toBe(false); expect(validCode('K7QX4')).toBe(false);
  });
  it('only new installs may redeem, and only in the first days', () => {
    expect(INVITE.reward).toBe(25);
    // Old user: the tour was done before the feature came.
    mem.set('hs-tutorial-done', '1');
    expect(canRedeem()).toBe(false);
    mem.clear();
    initInvite(); // no-op without the feature switched on, so read happens in canRedeem
    expect(canRedeem()).toBe(true);
    expect(canRedeem(Date.now() + 8 * 86_400_000)).toBe(false);
    mem.set('hs-invite', JSON.stringify({ first: Date.now(), redeemed: true }));
    expect(canRedeem()).toBe(false);
  });
});

describe('Freunde einladen: server', () => {
  it('registers a code, lets a new device redeem it once and the owner collect the coins once', async () => {
    const store = kv();
    expect((await invite(store, 'code', { code: 'K7QX4M', secret: hex('1'), install: hex('2') })).status).toBe(200);
    expect((await invite(store, 'code', { code: 'K7QX4M', secret: hex('1'), install: hex('2') })).status).toBe(200);
    expect((await invite(store, 'code', { code: 'K7QX4M', secret: hex('9'), install: hex('8') })).body.error).toBe('taken');
    // Own device, unknown code, broken input
    expect((await invite(store, 'redeem', { code: 'K7QX4M', install: hex('2') })).body.error).toBe('own');
    expect((await invite(store, 'redeem', { code: 'ZZZZZZ', install: hex('3') })).body.error).toBe('unknown');
    expect((await invite(store, 'redeem', { code: 'k7qx4m', install: hex('3') })).status).toBe(400);
    // A friend, then the same device again (e.g. after reinstalling)
    expect((await invite(store, 'redeem', { code: 'K7QX4M', install: hex('3') })).status).toBe(200);
    expect((await invite(store, 'redeem', { code: 'K7QX4M', install: hex('3') })).body.error).toBe('used');
    expect((await invite(store, 'redeem', { code: 'K7QX4M', install: hex('4') })).status).toBe(200);
    // Only the owner (with the secret) collects, and only once
    expect((await invite(store, 'claim', { code: 'K7QX4M', secret: hex('9') })).status).toBe(403);
    expect((await invite(store, 'claim', { code: 'K7QX4M', secret: hex('1') })).body.rewards).toBe(2);
    expect((await invite(store, 'claim', { code: 'K7QX4M', secret: hex('1') })).body.rewards).toBe(0);
    // Nothing personal stored: only hashes and counters
    expect([...store.m.values()].join(' ')).not.toContain(hex('3'));
  });
  it('stops at the limit per code', async () => {
    const store = kv();
    await invite(store, 'code', { code: 'K7QX4M', secret: hex('1'), install: hex('2') });
    store.m.set('c:K7QX4M', JSON.stringify({ ...JSON.parse(store.m.get('c:K7QX4M')!), n: MAX_PER_CODE }));
    expect((await invite(store, 'redeem', { code: 'K7QX4M', install: hex('5') })).body.error).toBe('full');
  });
  it('answers 503 without the invite storage', async () => {
    const worker = await import('../server/solve/src/index');
    const req = new Request('https://x/invite/claim', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: 'K7QX4M', secret: hex('1') }) });
    expect((await worker.default.fetch(req, {})).status).toBe(503);
  });
});
