import { addCoin } from './coins';
import { HandwriteNative, hasNative } from './native';
import { SOLVE } from './solve';

/**
 * „Freunde einladen“ (vom Inhaber so gewünscht, Dezember 2026): Jede und jeder hat einen festen Einladungscode.
 * Startet jemand Handwritten neu und gibt den Code unter „Münzen“ ein, bekommt die einladende Person
 * INVITE.reward Münzen, die neue Person INVITE.welcome als Startgeschenk.
 *
 * Der App Store sagt nicht, über wessen Link jemand die App geladen hat – deshalb ein Code statt eines Links.
 * Gegen Schummeln: Ein iPad kann nur einmal einen Code einlösen, auch nach Löschen und Neuinstallieren
 * (Schlüssel im Schlüsselbund, `inviteKey` in HandwriteNativePlugin.swift), nie den eigenen, und nur in den ersten
 * INVITE.days Tagen nach dem ersten Start. An den Server (server/solve, Pfade /invite/…) gehen nur der Code und
 * eine daraus abgeleitete, zufällige Kennung (kein Name, keine Inhalte).
 */
export const INVITE = {
  /** Shown only when the server has the invite storage (KV „INVITES“) – switch on after deploying it. */
  on: false,
  url: SOLVE.url,
  key: SOLVE.key,
  reward: 25,
  welcome: 10,
  days: 7,
  /** Where the invite link points (App Store page once it exists, until then the website). */
  link: 'https://huelsenfrucht-gif.github.io/handwrite-studio/',
};

const STATE = 'hs-invite';
type State = { first: number; redeemed?: boolean };
const mock = () => import.meta.env.DEV && typeof location !== 'undefined' && location.search.includes('invite');

/** iOS app only (the keychain is what makes it safe); the browser preview with ?invite shows it for testing. */
export const inviteAvailable = () => (INVITE.on && !!INVITE.url && hasNative()) || mock();

const readState = (): State => {
  try { const p = JSON.parse(localStorage.getItem(STATE) || 'null'); if (p && typeof p.first === 'number') return p; } catch { /* broken */ }
  // First time here: people who used the app before this feature count as old users (they did not just download it).
  const old = !!localStorage.getItem('hs-tutorial-done');
  const s: State = { first: old ? 0 : Date.now() };
  try { localStorage.setItem(STATE, JSON.stringify(s)); } catch { /* private mode */ }
  return s;
};
const writeState = (s: State) => { try { localStorage.setItem(STATE, JSON.stringify(s)); } catch { /* private mode */ } };

/** Call once at app start (before the tour ends), so a fresh install is told apart from an old user. */
export const initInvite = () => { if (inviteAvailable()) readState(); };

/** Whether this device may still enter a friend's code. */
export function canRedeem(now = Date.now()) {
  const s = readState();
  if (mock()) return !s.redeemed;
  return !s.redeemed && s.first > 0 && now - s.first < INVITE.days * 86_400_000;
}

// Codes without letters that look alike (0/O, 1/I/L).
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const normalizeCode = (raw: string) => raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
export const validCode = (code: string) => code.length === 6 && [...code].every(c => ALPHABET.includes(c));

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
const sha = async (text: string) => crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));

export type InviteId = { code: string; secret: string; install: string };
/** Code, secret (proves the code is ours when collecting coins) and device id, all derived from one keychain key. */
export async function deriveId(key: string): Promise<InviteId> {
  const c = new Uint8Array(await sha(`code:${key}`));
  const code = Array.from(c.slice(0, 6), b => ALPHABET[b % ALPHABET.length]).join('');
  return { code, secret: hex(await sha(`secret:${key}`)), install: hex(await sha(`install:${key}`)) };
}

let idPromise: Promise<InviteId> | null = null;
export function inviteId(): Promise<InviteId> {
  if (!idPromise) idPromise = (async () => {
    if (hasNative()) return deriveId((await HandwriteNative.inviteKey()).key);
    // Browser preview: a key in localStorage is enough for testing.
    let key = localStorage.getItem('hs-invite-dev');
    if (!key) { key = hex(crypto.getRandomValues(new Uint8Array(32)).buffer); localStorage.setItem('hs-invite-dev', key); }
    return deriveId(key);
  })().catch(e => { idPromise = null; throw e; });
  return idPromise;
}

type Reply = { ok?: boolean; error?: string; rewards?: number };
async function call(path: string, body: Record<string, unknown>): Promise<Reply> {
  if (mock() && !INVITE.on) return mockCall(path, body);
  const id = await inviteId();
  const res = await fetch(`${INVITE.url}/invite/${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-handwritten-key': INVITE.key, 'x-device': id.install.slice(0, 32) },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({})) as Reply;
  return res.ok ? { ok: true, ...data } : { error: data.error || 'offline' };
}

/** Browser preview: pretend the server said yes (code „TEST23“ is a friend's, anything else unknown). */
async function mockCall(path: string, body: Record<string, unknown>): Promise<Reply> {
  await new Promise(r => setTimeout(r, 400));
  if (path === 'redeem') return body.code === 'TEST23' ? { ok: true } : { error: 'unknown' };
  if (path === 'claim') return { ok: true, rewards: 0 };
  return { ok: true };
}

/** Makes the own code known to the server (once; again does no harm). */
let registered = false;
export async function registerCode() {
  if (registered) return;
  const id = await inviteId();
  const r = await call('code', { code: id.code, secret: id.secret, install: id.install });
  if (r.ok) registered = true;
  else if (r.error === 'taken') throw new Error('taken');
}

export type RedeemResult = 'ok' | 'invalid' | 'unknown' | 'own' | 'used' | 'late' | 'full' | 'offline';
/** Enters a friend's code: the friend gets INVITE.reward coins (collected on their device), we get INVITE.welcome. */
export async function redeemCode(raw: string): Promise<RedeemResult> {
  const code = normalizeCode(raw);
  if (!validCode(code)) return 'invalid';
  if (!canRedeem()) return readState().redeemed ? 'used' : 'late';
  let id: InviteId;
  try { id = await inviteId(); } catch { return 'offline'; }
  if (code === id.code) return 'own';
  let r: Reply;
  try { r = await call('redeem', { code, install: id.install }); } catch { return 'offline'; }
  if (r.ok) { writeState({ ...readState(), redeemed: true }); addCoin(INVITE.welcome); return 'ok'; }
  if (r.error === 'used') writeState({ ...readState(), redeemed: true });
  return (['unknown', 'own', 'used', 'full'] as const).find(e => e === r.error) || 'offline';
}

/** Collects coins for friends who entered our code since last time; returns how many friends that were. */
let claiming: Promise<number> | null = null;
export function claimInvites(): Promise<number> {
  if (!inviteAvailable()) return Promise.resolve(0);
  if (!claiming) claiming = (async () => {
    const id = await inviteId();
    await registerCode().catch(() => undefined);
    const r = await call('claim', { code: id.code, secret: id.secret });
    const n = Math.max(0, Math.min(100, Math.floor(Number(r.rewards) || 0)));
    if (n) addCoin(n * INVITE.reward);
    return n;
  })().catch(() => 0).finally(() => { claiming = null; });
  return claiming;
}
