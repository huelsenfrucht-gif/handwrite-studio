/**
 * „Lösen“ für Handwritten: ein Cloudflare Worker, der aus den letzten etwa 2 Minuten Unterrichtstext
 * alle gestellten Fragen herausfindet und kurz beantwortet.
 *
 * Was ankommt: nur Text (kein Ton, kein Name, keine Kennung außer einer zufälligen Geräte-ID für das
 * Ratenlimit). Nichts wird gespeichert oder protokolliert (keine Prompts, keine Antworten in Logs).
 *
 * Anbieter, in dieser Reihenfolge, nur kostenlose Kontingente (kein Weg zu Kosten):
 *   siehe src/providers.ts – strenge Freigabeliste (defaultDeny): Groq mit Schlüssel; Cloudflare Workers AI
 *   nur, wenn der Inhaber ALLOW_CLOUDFLARE_AI = "true" setzt; alle anderen nie.
 * Sind alle erschöpft, antwortet der Worker mit 503 „busy“, die App sagt dann freundlich Bescheid.
 */

import { mathText } from '../../../src/mathText';
import { invite, type KV } from './invite';
import { blockedReason, modelAllowed, providerAllowed, PROVIDERS, type Provider } from './providers';

export type Env = {
  AI?: { run(model: string, input: unknown): Promise<unknown> };
  LIMITER?: { limit(o: { key: string }): Promise<{ success: boolean }> };
  APP_KEY?: string;
  /** „Freunde einladen“ (KV namespace, see wrangler.toml). Without it the invite paths answer 503. */
  INVITES?: KV;
  /** API-Schlüssel der Anbieter (Secrets), z. B. GROQ_API_KEY. */
  [key: string]: unknown;
};

export type SolveRequest = { text: string; lang?: string; subject?: string };
export type SolveItem = { question: string; answer: string };
/** `items`: every question of the excerpt, in order. `question`/`answer` stay for older app versions:
 *  one question → as before; several → no title and all of them, numbered, in `answer`. */
export type SolveAnswer = { question: string; answer: string; found: boolean; items: SolveItem[] };

const MAX_TEXT = 5000, MAX_TOKENS = 2000, MAX_ITEMS = 6;

export function systemPrompt(lang: string) {
  const en = lang.startsWith('en');
  return en
    ? `You help a student during a lesson. You get the last 2 minutes of what was said in class (speech recognition, may contain errors).
Find EVERY content task given to the class in this excerpt, in order – not only the last one. It does not need a question mark: anything that requires thinking, knowing, calculating or formulating counts, e.g. "Calculate …", "Name three …", "Explain …", "Think about why …", "Describe …", "Compare …", "Summarise …", "Translate …", "Find an example of …", "Who can tell me …", "Now it's your turn: …", indirect tasks ("The question now is how to …") and half sentences the class should complete.
  Not a task: pure organisation (open your books, be quiet, homework collection, break), reprimands, small talk and questions the teacher answers right away.
  If a task refers to something you cannot see (book page, worksheet, board), solve as much as possible from what was said, otherwise give a short helpful answer on the topic and say in a few words what is missing.
  If the same task is repeated or rephrased, list it once.
Answer each one the way a good student would answer in class: correct, short, easy to say out loud.
- Knowledge question: 1–3 sentences.
- Calculation: the result first; steps (at most 3, short) only if the calculation is not trivial.
- Accuracy first: double-check every number (units, signs, times) and every fact (years, names); state only what you are sure of.
- Speech recognition makes mistakes: read \"x squared\" as x², recognise misspelled terms from context. Use the earlier text as context (topic, numbers of the task).
- Never invent numbers or facts that are missing from the task. If the task is incomplete, say briefly what is missing.
- Write formulas with Unicode (², π, √), no LaTeX.
If there is no content task, write exactly NONE after QUESTION.
Reply in exactly this format, one block per task (at most 6), nothing else:
QUESTION: <the task as a short question or instruction in one sentence>
ANSWER: <the answer>`
    : `Du hilfst einer Schülerin oder einem Schüler im Unterricht. Du bekommst die letzten 2 Minuten aus dem Unterricht als Text (Spracherkennung, kann Fehler enthalten).
Finde JEDEN inhaltlichen Arbeitsauftrag an die Klasse in diesem Ausschnitt, in der Reihenfolge, in der er gestellt wurde – nicht nur den letzten. Das muss keine Frage mit Fragezeichen sein. Dazu zählt alles, wofür man nachdenken, etwas wissen, rechnen oder etwas formulieren muss, z. B.:
  „Berechnet …“, „Nennt drei …“, „Erklärt mal …“, „Überlegt euch, warum …“, „Beschreibt …“, „Vergleicht …“, „Fasst zusammen …“, „Übersetzt …“, „Findet ein Beispiel für …“, „Begründet …“, „Stellt eine Vermutung auf …“, „Ich möchte von euch wissen …“, „Mich würde interessieren …“, „Wer kann mir sagen …“, „Jetzt seid ihr dran: …“, „Schreibt auf, was …“, auch indirekte Aufträge wie „Die Frage ist jetzt, wie man … berechnet“ oder eine halbe Aussage, die die Klasse ergänzen soll („Das Kraftwerk der Zelle ist das …“).
  Kein Arbeitsauftrag: reine Organisation (Hefte raus, Seite aufschlagen, leise sein, Hausaufgaben einsammeln, Pause), Ermahnungen, Smalltalk und Fragen, die die Lehrkraft selbst gleich beantwortet.
  Bezieht sich ein Auftrag auf etwas, das du nicht siehst (Buchseite, Arbeitsblatt, Tafel), löse so viel wie aus dem Gesagten möglich und gib sonst eine kurze, hilfreiche Antwort zum Thema; sag in einem Halbsatz, was dir fehlt.
  Wird derselbe Auftrag wiederholt oder umformuliert, nimm ihn nur einmal.
Beantworte jeden so, wie ein guter Schüler sich melden würde: richtig, kurz, gut laut vorzulesen.
- Wissensfrage: 1–3 Sätze. „Nennt/Beschreibt/Vergleicht“: kurze Stichpunkte in einer Zeile oder 2–4 Sätze.
- Rechnung: zuerst das Ergebnis; Rechenschritte (höchstens 3, kurz) nur, wenn die Rechnung nicht ganz einfach ist.
- Genauigkeit vor Tempo: Rechne jede Zahl sorgfältig nach (Einheiten, Vorzeichen, Uhrzeiten), prüfe Fakten (Jahreszahlen, Namen) und gib nur an, was du sicher weißt.
- Die Spracherkennung macht Fehler: Lies „x Quadrat“ als x², „durch“ als ÷, erkenne falsch geschriebene Fachwörter am Zusammenhang. Nutze den Text davor als Zusammenhang (Thema, Zahlen aus der Aufgabe).
- Erfinde keine Zahlen oder Fakten, die in der Aufgabe fehlen. Ist die Aufgabe unvollständig, sag kurz, was fehlt.
- Formeln mit Unicode (², π, √), kein LaTeX.
- Antworte auf Deutsch, außer die Frage war in einer Fremdsprache (Englisch-, Französisch-, Spanischunterricht): dann in dieser Sprache.
Gibt es keinen inhaltlichen Arbeitsauftrag, schreib nach FRAGE genau KEINE.
Antworte genau in diesem Format, ein Block pro Auftrag (höchstens 6), sonst nichts:
FRAGE: <der Auftrag als kurze Frage oder Aufgabe in einem Satz>
ANTWORT: <die Antwort>`;
}

/** Reads one or more „FRAGE: … ANTWORT: …“ blocks (or QUESTION/ANSWER); tolerant of extra words and thinking blocks. */
export function parseAnswer(raw: string): SolveAnswer {
  const text = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/\*\*/g, '').trim();
  const items: SolveItem[] = [];
  const block = /(?:FRAGE|QUESTION)\s*\d*\s*:\s*([\s\S]*?)\n\s*(?:ANTWORT|ANSWER)\s*\d*\s*:\s*([\s\S]*?)(?=\n\s*(?:FRAGE|QUESTION)\s*\d*\s*:|$)/gi;
  for (let m; (m = block.exec(text));) {
    const question = mathText(m[1].trim()), answer = mathText(m[2].trim());
    if (!answer || /^(KEINE|NONE)\b/i.test(question) || /^(KEINE|NONE)\b/i.test(answer) || /^(ANTWORT|ANSWER)\s*:/i.test(question)) continue;
    if (!items.some(x => x.question.toLowerCase() === question.toLowerCase())) items.push({ question, answer });
  }
  // A reply without the format (some small models) counts as one answer without a title.
  if (!items.length && !/(?:FRAGE|QUESTION)\s*\d*\s*:/i.test(text) && text && !/^(KEINE|NONE)\b/i.test(text)) items.push({ question: '', answer: mathText(text) });
  const list = items.slice(0, MAX_ITEMS);
  if (!list.length) return { question: '', answer: '', found: false, items: [] };
  if (list.length === 1) return { question: list[0].question, answer: list[0].answer, found: true, items: list };
  return { question: '', answer: list.map((x, n) => `${n + 1}. ${x.question}\n${x.answer}`).join('\n\n'), found: true, items: list };
}

export function cleanRequest(body: unknown): SolveRequest | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  if (typeof b.text !== 'string') return null;
  const text = b.text.replace(/\s+/g, ' ').trim().slice(-MAX_TEXT);
  if (text.length < 8) return null;
  const lang = typeof b.lang === 'string' && /^[a-z]{2}(-[A-Za-z]{2})?$/.test(b.lang) ? b.lang : 'de';
  const subject = typeof b.subject === 'string' ? b.subject.slice(0, 40).replace(/[^\p{L}\p{N} -]/gu, '') : '';
  return { text, lang, subject };
}

const userPrompt = (r: SolveRequest) => `${r.subject ? `Fach: ${r.subject}\n` : ''}Unterricht (die letzten 2 Minuten), löse alle Fragen und Arbeitsaufträge darin:\n"""${r.text}"""`;

class Busy extends Error {}
class Limited extends Error { constructor(msg: string, public untilMs: number) { super(msg); } }

const messages = (r: SolveRequest) => [{ role: 'system', content: systemPrompt(r.lang || 'de') }, { role: 'user', content: userPrompt(r) }];
const nextUtcMidnight = (now: number) => { const d = new Date(now); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1); };
/** How long a provider rests after hitting a limit: until the daily reset for daily quotas, else Retry-After or a minute. */
function restUntil(status: number, text: string, retryAfter: string | null, now: number) {
  if (/daily|per day|\bday\b|4006|neurons|quota/i.test(text)) return status === 429 && !/daily|per day|4006|neurons/i.test(text) ? now + 60_000 : nextUtcMidnight(now);
  const s = Number(retryAfter); return now + (Number.isFinite(s) && s > 0 ? Math.min(s, 3600) * 1000 : 60_000);
}

async function viaOpenAI(p: Provider, key: string, r: SolveRequest, signal: AbortSignal): Promise<string> {
  const res = await fetch(`${p.baseUrl}/chat/completions`, {
    method: 'POST', signal,
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({ model: p.model, temperature: 0.2, max_tokens: MAX_TOKENS, ...p.extra, messages: messages(r) }),
  });
  if (res.status === 429 || res.status === 402 || res.status === 413) { const text = await res.text().catch(() => ''); throw new Limited(`${p.id} ${res.status}`, restUntil(res.status, text, res.headers.get('retry-after'), Date.now())); }
  if (!res.ok) throw new Error(`${p.id} ${res.status}`);
  const data = await res.json() as { choices?: { message?: { content?: string | null } }[] };
  return data.choices?.[0]?.message?.content || '';
}

async function viaWorkersAI(env: Env, p: Provider, r: SolveRequest): Promise<string> {
  if (!env.AI) throw new Error('no ai binding');
  try {
    const out = await env.AI.run(p.model, { temperature: 0.2, max_tokens: MAX_TOKENS, ...p.extra, messages: messages(r) }) as { response?: unknown; choices?: { message?: { content?: string | null } }[] };
    return (typeof out?.response === 'string' ? out.response : '') || out?.choices?.[0]?.message?.content || '';
  } catch (e) {
    const msg = String((e as Error)?.message || e);
    if (/4006|daily free allocation|neurons|quota|capacity|429|rate/i.test(msg)) throw new Limited(`${p.id} ${msg.slice(0, 80)}`, restUntil(429, msg, null, Date.now()));
    throw e;
  }
}

/** Health of each provider, kept while this server instance lives (no content, nothing stored). */
type Health = { restUntil: number; fails: number; ok: number; errors: number; limited: number; ms: number };
const health = new Map<string, Health>();
const stat = (id: string) => { let h = health.get(id); if (!h) health.set(id, h = { restUntil: 0, fails: 0, ok: 0, errors: 0, limited: 0, ms: 0 }); return h; };
export const resetHealth = () => health.clear();

const hasKey = (env: Env, p: Provider) => p.kind === 'workers-ai' ? !!env.AI : typeof env[p.keyEnv || ''] === 'string' && !!env[p.keyEnv || ''];

/** Providers that may run now: allowed by the policy and the licence check, key present (if needed),
 *  not resting after a limit or repeated errors. */
export function usable(env: Env, now = Date.now(), list = PROVIDERS) {
  return list.filter(p => providerAllowed(p, env) && modelAllowed(p) && hasKey(env, p) && stat(p.id).restUntil <= now);
}

/** Tries the free providers one after another (never two at once – that would waste free quota). */
export async function solve(env: Env, r: SolveRequest, list = PROVIDERS): Promise<SolveAnswer> {
  for (const p of usable(env, Date.now(), list)) {
    const h = stat(p.id), started = Date.now(), c = new AbortController(), timer = setTimeout(() => c.abort(), p.timeoutMs);
    try {
      const raw = p.kind === 'openai' ? await viaOpenAI(p, String(env[p.keyEnv || '']), r, c.signal) : await Promise.race([viaWorkersAI(env, p, r), new Promise<string>((_, no) => c.signal.addEventListener('abort', () => no(new Error('timeout'))))]);
      if (!raw.trim()) throw new Error(`${p.id} empty`);
      h.ok++; h.fails = 0; h.ms = h.ms ? Math.round(h.ms * 0.8 + (Date.now() - started) * 0.2) : Date.now() - started;
      return parseAnswer(raw);
    } catch (e) {
      if (e instanceof Limited) { h.limited++; h.restUntil = e.untilMs; }
      else { h.errors++; if (++h.fails >= 3) { h.restUntil = Date.now() + 120_000; h.fails = 0; } }
      console.warn('[solve] provider failed', p.id, (e as Error).message);
    } finally { clearTimeout(timer); }
  }
  throw new Busy('all providers busy');
}

/** Identical requests at the same moment (e.g. a whole class taps „Lösen“) share one answer. */
const inflight = new Map<string, Promise<SolveAnswer>>();
export function solveShared(env: Env, r: SolveRequest) {
  const key = `${r.lang}|${r.subject}|${r.text}`;
  let p = inflight.get(key);
  if (!p) { p = solve(env, r).finally(() => inflight.delete(key)); inflight.set(key, p); }
  return p;
}

/** Overview for the owner: which providers are on, resting or failing (no content, no keys). */
export function status(env: Env, now = Date.now()) {
  return PROVIDERS.map(p => {
    const h = stat(p.id), keyOk = hasKey(env, p), blocked = blockedReason(p, env);
    return { id: p.id, model: p.model, license: p.license, on: !blocked && keyOk, blocked: blocked || null, key: p.kind === 'workers-ai' ? 'cloudflare' : keyOk ? 'set' : `missing ${p.keyEnv}`,
      resting: h.restUntil > now ? new Date(h.restUntil).toISOString() : null, ok: h.ok, errors: h.errors, limited: h.limited, avgMs: h.ms, note: p.note };
  });
}

const cors = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-allow-headers': 'content-type, x-handwritten-key, x-device' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...cors } });

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    const url = new URL(req.url);
    const isStatus = req.method === 'GET' && url.pathname === '/status';
    const inviteAction = req.method === 'POST' && /^\/invite\/(code|redeem|claim)$/.exec(url.pathname)?.[1];
    if (!isStatus && !inviteAction && (req.method !== 'POST' || url.pathname !== '/solve')) return json({ error: 'not_found' }, 404);
    // Not a real secret (it ships inside the app), but it keeps random callers away.
    if (env.APP_KEY && req.headers.get('x-handwritten-key') !== env.APP_KEY && url.searchParams.get('key') !== env.APP_KEY) return json({ error: 'forbidden' }, 403);
    if (isStatus) return json({ time: new Date().toISOString(), note: 'Nur diese Server-Instanz, seit ihrem Start.', providers: status(env) });
    if (Number(req.headers.get('content-length') || 0) > 20000) return json({ error: 'too_large' }, 413);
    const device = (req.headers.get('x-device') || req.headers.get('cf-connecting-ip') || 'anon').slice(0, 64);
    if (env.LIMITER && !(await env.LIMITER.limit({ key: device })).success) return json({ error: 'slow_down' }, 429);
    let body: unknown; try { body = await req.json(); } catch { return json({ error: 'bad_request' }, 400); }
    if (inviteAction) {
      if (!env.INVITES) return json({ error: 'off' }, 503);
      if (!body || typeof body !== 'object') return json({ error: 'bad_request' }, 400);
      const r = await invite(env.INVITES, inviteAction, body as Record<string, unknown>);
      return json(r.body, r.status);
    }
    const r = cleanRequest(body); if (!r) return json({ error: 'bad_request' }, 400);
    try { return json(await solveShared(env, r)); }
    catch { return json({ error: 'busy' }, 503); }
  },
};
