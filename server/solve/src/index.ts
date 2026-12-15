/**
 * „Lösen“ für Handwritten: ein Cloudflare Worker, der aus den letzten etwa 90 Sekunden Unterrichtstext
 * die zuletzt gestellte Frage oder Aufgabe herausfindet und kurz beantwortet.
 *
 * Was ankommt: nur Text (kein Ton, kein Name, keine Kennung außer einer zufälligen Geräte-ID für das
 * Ratenlimit). Nichts wird gespeichert oder protokolliert (keine Prompts, keine Antworten in Logs).
 *
 * Anbieter, in dieser Reihenfolge, nur kostenlose Kontingente (kein Weg zu Kosten):
 *   1. Groq (nur wenn GROQ_API_KEY als Secret gesetzt ist; Free-Tier ohne Zahlungsmittel)
 *   2. Cloudflare Workers AI MODEL (Free-Plan: 10.000 Neurons am Tag, danach Fehler statt Rechnung)
 *   3. Cloudflare Workers AI FALLBACK_MODEL (kleiner, braucht weniger vom Tageskontingent)
 * Sind alle erschöpft, antwortet der Worker mit 503 „busy“, die App sagt dann freundlich Bescheid.
 */

export type Env = {
  AI?: { run(model: string, input: unknown): Promise<unknown> };
  LIMITER?: { limit(o: { key: string }): Promise<{ success: boolean }> };
  APP_KEY?: string;
  MODEL?: string;
  FALLBACK_MODEL?: string;
  GROQ_API_KEY?: string;
  GROQ_MODEL?: string;
};

export type SolveRequest = { text: string; lang?: string; subject?: string };
export type SolveAnswer = { question: string; answer: string; found: boolean };

const MAX_TEXT = 4000, MAX_TOKENS = 400;
const DEFAULT_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
const DEFAULT_FALLBACK = '@cf/meta/llama-3.1-8b-instruct-fp8-fast';
const DEFAULT_GROQ = 'openai/gpt-oss-120b';

export function systemPrompt(lang: string) {
  const en = lang.startsWith('en');
  return en
    ? `You help a student during a lesson. You get the last 90 seconds of what was said in class (speech recognition, may contain errors).
Find the LAST question or task the teacher asked the class (e.g. "What is …?", "Calculate …", "Name three …", "Why …?"). Ignore small talk and organisation.
Answer it the way a good student would answer in class: correct, short, easy to say out loud.
- Knowledge question: 1–3 sentences.
- Calculation: the result first, then at most 3 short steps.
- Never invent numbers or facts that are missing from the task. If the task is incomplete, say what is missing.
- Write formulas with Unicode (², π, √), no LaTeX.
If there is no clear question or task, write exactly NONE after QUESTION.
Reply in exactly this format:
QUESTION: <the question in one sentence>
ANSWER: <the answer>`
    : `Du hilfst einer Schülerin oder einem Schüler im Unterricht. Du bekommst die letzten 90 Sekunden aus dem Unterricht als Text (Spracherkennung, kann Fehler enthalten).
Finde die LETZTE Frage oder Aufgabe, die die Lehrkraft der Klasse gestellt hat (z. B. „Was ist …?“, „Berechnet …“, „Nennt drei …“, „Warum …?“). Smalltalk und Organisatorisches ignorierst du.
Beantworte sie so, wie ein guter Schüler sich melden würde: richtig, kurz, gut laut vorzulesen.
- Wissensfrage: 1–3 Sätze.
- Rechnung: zuerst das Ergebnis, dann höchstens 3 kurze Schritte.
- Erfinde keine Zahlen oder Fakten, die in der Aufgabe fehlen. Ist die Aufgabe unvollständig, sag, was fehlt.
- Formeln mit Unicode (², π, √), kein LaTeX.
- Antworte auf Deutsch, außer die Frage war in einer Fremdsprache (Englisch-, Französisch-, Spanischunterricht): dann in dieser Sprache.
Gibt es keine klare Frage oder Aufgabe, schreib nach FRAGE genau KEINE.
Antworte genau in diesem Format:
FRAGE: <die Frage in einem Satz>
ANTWORT: <die Antwort>`;
}

/** Reads „FRAGE: … ANTWORT: …“ (or QUESTION/ANSWER); tolerant of extra words and thinking blocks. */
export function parseAnswer(raw: string): SolveAnswer {
  const text = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/\*\*/g, '').trim();
  const q = /(?:FRAGE|QUESTION)\s*:\s*([\s\S]*?)(?=\n\s*(?:ANTWORT|ANSWER)\s*:|$)/i.exec(text);
  const a = /(?:ANTWORT|ANSWER)\s*:\s*([\s\S]*)$/i.exec(text);
  const question = (q?.[1] || '').trim(), answer = (a?.[1] || (q ? '' : text)).trim();
  const none = /^(KEINE|NONE|ANTWORT\s*:|ANSWER\s*:)/i.test(question) || !answer || /^(KEINE|NONE)\b/i.test(answer);
  return { question: none ? '' : question, answer: none ? '' : answer, found: !none };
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

const userPrompt = (r: SolveRequest) => `${r.subject ? `Fach: ${r.subject}\n` : ''}Unterricht (die letzten 90 Sekunden):\n"""${r.text}"""`;

class Busy extends Error {}

async function viaGroq(env: Env, r: SolveRequest, signal: AbortSignal): Promise<string> {
  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST', signal,
    headers: { authorization: `Bearer ${env.GROQ_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ model: env.GROQ_MODEL || DEFAULT_GROQ, temperature: 0.2, max_tokens: MAX_TOKENS, messages: [{ role: 'system', content: systemPrompt(r.lang || 'de') }, { role: 'user', content: userPrompt(r) }] }),
  });
  if (res.status === 429 || res.status >= 500) throw new Busy(`groq ${res.status}`);
  if (!res.ok) throw new Error(`groq ${res.status}`);
  const data = await res.json() as { choices?: { message?: { content?: string } }[] };
  return data.choices?.[0]?.message?.content || '';
}

async function viaWorkersAI(env: Env, model: string, r: SolveRequest): Promise<string> {
  if (!env.AI) throw new Busy('no ai binding');
  const out = await env.AI.run(model, { temperature: 0.2, max_tokens: MAX_TOKENS, messages: [{ role: 'system', content: systemPrompt(r.lang || 'de') }, { role: 'user', content: userPrompt(r) }] }) as { response?: string; choices?: { message?: { content?: string } }[] };
  return out?.response ?? out?.choices?.[0]?.message?.content ?? '';
}

/** Tries the free providers one after another; never two at once (that would waste free quota). */
export async function solve(env: Env, r: SolveRequest): Promise<SolveAnswer> {
  const steps: (() => Promise<string>)[] = [];
  if (env.GROQ_API_KEY) steps.push(() => { const c = new AbortController(); const tm = setTimeout(() => c.abort(), 12000); return viaGroq(env, r, c.signal).finally(() => clearTimeout(tm)); });
  steps.push(() => viaWorkersAI(env, env.MODEL || DEFAULT_MODEL, r));
  steps.push(() => viaWorkersAI(env, env.FALLBACK_MODEL || DEFAULT_FALLBACK, r));
  for (const step of steps) {
    try { const raw = await step(); if (raw.trim()) return parseAnswer(raw); }
    catch (e) { console.warn('[solve] provider failed', (e as Error).message); }
  }
  throw new Busy('all providers busy');
}

const cors = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'content-type, x-handwritten-key, x-device' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...cors } });

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    const url = new URL(req.url);
    if (req.method !== 'POST' || url.pathname !== '/solve') return json({ error: 'not_found' }, 404);
    // Not a real secret (it ships inside the app), but it keeps random callers away.
    if (env.APP_KEY && req.headers.get('x-handwritten-key') !== env.APP_KEY) return json({ error: 'forbidden' }, 403);
    if (Number(req.headers.get('content-length') || 0) > 20000) return json({ error: 'too_large' }, 413);
    const device = (req.headers.get('x-device') || req.headers.get('cf-connecting-ip') || 'anon').slice(0, 64);
    if (env.LIMITER && !(await env.LIMITER.limit({ key: device })).success) return json({ error: 'slow_down' }, 429);
    let body: unknown; try { body = await req.json(); } catch { return json({ error: 'bad_request' }, 400); }
    const r = cleanRequest(body); if (!r) return json({ error: 'bad_request' }, 400);
    try { return json(await solve(env, r)); }
    catch { return json({ error: 'busy' }, 503); }
  },
};
