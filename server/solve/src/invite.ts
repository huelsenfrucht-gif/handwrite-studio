/**
 * „Freunde einladen“: merkt sich je Einladungscode, wie viele neue Geräte ihn eingelöst haben, bis die
 * einladende App die Münzen abholt. Gespeichert (Cloudflare KV „INVITES“), ohne Namen oder Inhalte:
 *   c:<Code>  → { s: Hash des Geheimnisses, o: Hash der Geräte-Kennung des Besitzers, p: offen, n: insgesamt }
 *   i:<Hash der Geräte-Kennung> → „1“ (dieses Gerät hat schon einen Code eingelöst)
 * Die Geräte-Kennung leitet die App aus einem Zufallsschlüssel im Schlüsselbund ab (übersteht Neuinstallieren).
 */
export type KV = { get(key: string): Promise<string | null>; put(key: string, value: string): Promise<void> };
type CodeRec = { s: string; o: string; p: number; n: number };

/** At most this many friends per code (guards against abuse; far more than anyone invites). */
export const MAX_PER_CODE = 200;
const CODE = /^[A-HJKMNP-Z2-9]{6}$/, HEX = /^[0-9a-f]{64}$/;

const hash = async (text: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`hw-invite:${text}`)))].map(b => b.toString(16).padStart(2, '0')).join('');
const readRec = async (kv: KV, code: string) => { try { return JSON.parse(await kv.get(`c:${code}`) || 'null') as CodeRec | null; } catch { return null; } };

export type InviteReply = { status: number; body: Record<string, unknown> };
const ok = (body: Record<string, unknown> = {}): InviteReply => ({ status: 200, body: { ok: true, ...body } });
const no = (status: number, error: string): InviteReply => ({ status, body: { error } });

export async function invite(kv: KV, action: string, b: Record<string, unknown>): Promise<InviteReply> {
  const code = typeof b.code === 'string' ? b.code : '', secret = typeof b.secret === 'string' ? b.secret : '', install = typeof b.install === 'string' ? b.install : '';
  if (!CODE.test(code)) return no(400, 'bad_request');
  if (action === 'code') {
    if (!HEX.test(secret) || !HEX.test(install)) return no(400, 'bad_request');
    const rec = await readRec(kv, code), s = await hash(secret);
    if (!rec) { await kv.put(`c:${code}`, JSON.stringify({ s, o: await hash(install), p: 0, n: 0 } satisfies CodeRec)); return ok(); }
    return rec.s === s ? ok() : no(409, 'taken');
  }
  if (action === 'redeem') {
    if (!HEX.test(install)) return no(400, 'bad_request');
    const device = await hash(install);
    if (await kv.get(`i:${device}`)) return no(409, 'used');
    const rec = await readRec(kv, code);
    if (!rec) return no(404, 'unknown');
    if (rec.o === device) return no(409, 'own');
    if (rec.n >= MAX_PER_CODE) return no(409, 'full');
    await kv.put(`i:${device}`, '1');
    await kv.put(`c:${code}`, JSON.stringify({ ...rec, p: rec.p + 1, n: rec.n + 1 }));
    return ok();
  }
  if (action === 'claim') {
    if (!HEX.test(secret)) return no(400, 'bad_request');
    const rec = await readRec(kv, code);
    if (!rec) return ok({ rewards: 0 });
    if (rec.s !== await hash(secret)) return no(403, 'forbidden');
    if (rec.p > 0) await kv.put(`c:${code}`, JSON.stringify({ ...rec, p: 0 }));
    return ok({ rewards: rec.p });
  }
  return no(404, 'not_found');
}
