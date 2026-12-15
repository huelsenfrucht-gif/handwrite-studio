/**
 * Alle KI-Anbieter für „Lösen“ an einer Stelle. Ein neuer Anbieter ist ein Eintrag hier.
 *
 * Regeln (vom Inhaber so gewünscht, Dezember 2026):
 * - Nur dauerhaft kostenlose Kontingente, nie ein Weg zu Kosten (keine Zahlungsmittel hinterlegen).
 * - Nur Anbieter, die Eingaben nicht zum Training nutzen und nicht dauerhaft speichern, mit
 *   Auftragsverarbeitungsvertrag (DSGVO) – die App wird von Schülerinnen und Schülern genutzt.
 * - Keine Mehrfachkonten, um Limits zu umgehen.
 * - `allowed: false` = geprüft, aber (noch) nicht zulässig; bleibt aus, auch wenn ein Schlüssel da ist.
 * - Ein Anbieter mit `keyEnv` läuft nur, wenn der Schlüssel als Secret gesetzt ist
 *   (`npx wrangler secret put <keyEnv>`), und muss dann in der Datenschutzerklärung stehen.
 * Reihenfolge = Priorität: schnelle und kluge Modelle zuerst, kleinere als Reserve.
 */
export type Provider = {
  id: string;
  kind: 'workers-ai' | 'openai';
  model: string;
  /** OpenAI-kompatible Adresse (nur `openai`). */
  baseUrl?: string;
  /** Name des Secrets mit dem API-Schlüssel (nur `openai`). */
  keyEnv?: string;
  /** Zusätzliche Felder für die Anfrage, z. B. wie gründlich ein Denk-Modell nachdenkt. */
  extra?: Record<string, unknown>;
  allowed: boolean;
  timeoutMs: number;
  note: string;
};

export const PROVIDERS: Provider[] = [
  {
    id: 'groq-gpt-oss-120b', kind: 'openai', baseUrl: 'https://api.groq.com/openai/v1', keyEnv: 'GROQ_API_KEY',
    model: 'openai/gpt-oss-120b', extra: { reasoning_effort: 'low' }, allowed: true, timeoutMs: 15000,
    note: 'Groq Free: 100 Anfragen/Tag, 10/Minute. Kein Training mit Eingaben, Zero Data Retention einstellbar, DPA mit SCCs. Sehr schnell.',
  },
  {
    id: 'cf-gpt-oss-120b', kind: 'workers-ai', model: '@cf/openai/gpt-oss-120b', extra: { reasoning_effort: 'low' },
    allowed: true, timeoutMs: 25000,
    note: 'Cloudflare Workers AI (Free: 10.000 Neurons/Tag für alle Modelle zusammen, ca. 30 pro Lösung). Im Test 9/9 Schulaufgaben richtig, 4–5 s.',
  },
  {
    id: 'groq-qwen3.8-27b', kind: 'openai', baseUrl: 'https://api.groq.com/openai/v1', keyEnv: 'GROQ_API_KEY',
    model: 'qwen/qwen3.8-27b', extra: { reasoning_effort: 'none' }, allowed: true, timeoutMs: 15000,
    note: 'Groq Free, eigenes Tageslimit je Modell.',
  },
  {
    id: 'cf-llama-3.3-70b', kind: 'workers-ai', model: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
    allowed: true, timeoutMs: 15000, note: 'Cloudflare, schnell (1–3 s), etwas weniger genau als gpt-oss.',
  },
  {
    id: 'groq-gpt-oss-20b', kind: 'openai', baseUrl: 'https://api.groq.com/openai/v1', keyEnv: 'GROQ_API_KEY',
    model: 'openai/gpt-oss-20b', extra: { reasoning_effort: 'low' }, allowed: true, timeoutMs: 15000,
    note: 'Groq Free, kleineres Modell als Reserve.',
  },
  {
    id: 'cf-gpt-oss-20b', kind: 'workers-ai', model: '@cf/openai/gpt-oss-20b', extra: { reasoning_effort: 'low' },
    allowed: true, timeoutMs: 20000, note: 'Cloudflare, kleineres Modell als letzte Reserve (braucht wenig vom Tageskontingent).',
  },
  {
    id: 'sambanova-gpt-oss-120b', kind: 'openai', baseUrl: 'https://api.sambanova.ai/v1', keyEnv: 'SAMBANOVA_API_KEY',
    model: 'gpt-oss-120b', allowed: false, timeoutMs: 15000,
    note: 'Free Tier 20 Anfragen/Tag. AUS: Training/Speicherdauer nicht eindeutig geregelt, Modelle nur „Preview“.',
  },
];

/* Geprüft und bewusst NICHT eingebaut (Stand 15.12.2026, offizielle Seiten):
 * - Google Gemini (kostenlos): Nutzung zur Produktverbesserung, menschliche Prüfer; im EWR nur bezahlt; unter 18 verboten.
 * - Cerebras: kein dauerhaft kostenloses Kontingent (nur 30-Tage-Testguthaben mit Kreditkarte).
 * - Mistral: keine kostenlose API mehr (Free-Modus ohne API-Nutzung).
 * - OpenRouter-Gratismodelle, Z.AI, LLM7, Kilo Code, Typhoon, Aion Labs u. a.: wechselnde Unteranbieter bzw.
 *   unklare Speicherung/Training oder Sitz außerhalb von EU/DPF – für Schülerdaten nicht geeignet.
 * - Bezahlanbieter (OpenAI, Anthropic, Together, Fireworks, DeepInfra …): würden Kosten verursachen.
 */
