/**
 * Alle KI-Anbieter für „Lösen“ an einer Stelle, mit einer strengen Freigabeliste.
 *
 * Grundlage: Vertrags- und Produktionsprüfung vom 17.12.2026 (vom Inhaber so übernommen, 20.12.2026).
 * Grundsatz „defaultDeny“: Was nicht ausdrücklich freigegeben ist, läuft nicht. Ein fehlendes Verbot zählt
 * nicht als Erlaubnis. Ein Modell läuft nur, wenn ALLE Prüfungen bestanden sind:
 *   1. kostenloser Produktions-Tarif (kein Trial, kein Dev-/Evaluations-Zugang, nie ein Weg zu Kosten),
 *   2. Nutzung in einer öffentlichen App eines Dritten erlaubt,
 *   3. Antworten dürfen an unsere Nutzer weitergegeben werden,
 *   4. die Lizenz des konkreten Modells ist bestätigt und steht in LICENSE_ALLOWLIST,
 *   5. geeignet für Minderjährige und für Unterrichtstext.
 * 1–3 und 5 stehen je Anbieter in PROVIDER_POLICY, 4 je Modell (`license`, `verified`).
 * Neue Modelle werden nie automatisch freigegeben, nur weil ein Anbieter sie als „free“ oder „$0“ führt.
 *
 * Weitere Regeln:
 * - Je Anbieter nur ein Konto; keine Mehrfachkonten oder Schlüssel-Wechsel, um Limits zu umgehen.
 * - Ist das Gratis-Kontingent eines Anbieters erschöpft, ruht er bis zum regulären Reset (siehe index.ts).
 * - Keine Zahlungsmittel bei Anbietern hinterlegen.
 * - Ein Anbieter mit `keyEnv` läuft nur mit gesetztem Secret (`npx wrangler secret put <keyEnv>`) und muss
 *   in der Datenschutzerklärung stehen.
 * Reihenfolge = Priorität.
 */

/** Grundeinstellungen (wie in der Prüfung empfohlen). Nur zur Dokumentation und für die Tests – nicht ändern. */
export const POLICY = {
  defaultDeny: true,
  allowPaidFallback: false,
  allowTrialProviders: false,
  allowUnverifiedModels: false,
  allowMultiAccountQuotaBypass: false,
} as const;

/** ALLOW: läuft. CONDITIONAL: nur, wenn der Inhaber den Schalter `enableEnv` = "true" setzt (nach Klärung).
 *  UNVERIFIED / TRIAL_ONLY / DENY: läuft nie, auch nicht mit Schlüssel. */
export type ProviderStatus = 'ALLOW' | 'CONDITIONAL' | 'UNVERIFIED' | 'TRIAL_ONLY' | 'DENY';
export type ProviderPolicy = { status: ProviderStatus; reason: string; enableEnv?: string };

export const PROVIDER_POLICY: Record<string, ProviderPolicy> = {
  groq: {
    status: 'ALLOW',
    reason: 'Kostenloser, nutzungsbegrenzter Tarif; Vertrag erlaubt ausdrücklich die Einbindung in eigene „Customer Applications“ und die Bereitstellung an eigene „End Users“, auch wenn diese minderjährig sein können (Verantwortung für Jugend-/Datenschutz bei uns).',
  },
  cloudflare: {
    status: 'CONDITIONAL', enableEnv: 'ALLOW_CLOUDFLARE_AI',
    reason: 'Workers AI erlaubt Apps für Dritte (10.000 Neurons/Tag frei), aber Cloudflare-Dienste sind laut eigener Regel nicht für unter 16-Jährige bestimmt. Erst nach Klärung einschalten: ALLOW_CLOUDFLARE_AI = "true" in wrangler.toml.',
  },
  aion_labs: { status: 'CONDITIONAL', reason: 'Kommerzielle Rechte sehr klar, aber Dienst nur für Erwachsene (keine Daten von unter 18-Jährigen). Nicht eingebaut.' },
  openrouter: { status: 'UNVERIFIED', reason: 'Gratis-Routen vorhanden, Rechte je Unteranbieter/Modell unterschiedlich.' },
  typhoon: { status: 'UNVERIFIED', reason: 'Eingaben dürfen keine personenbezogenen Daten enthalten; Freigabe als öffentliches Backend unklar.' },
  ollama_cloud: { status: 'UNVERIFIED', reason: 'Free-Plan vorhanden, öffentliche Drittanbieter-Nutzung und Minderjährige nicht ausdrücklich geregelt; Dienst 18+.' },
  scaleway: { status: 'UNVERIFIED', reason: 'Gratis-Kontingent geht in kostenpflichtige Nutzung über; Vertragsrechte für unseren Fall nicht bestätigt.' },
  llm7: { status: 'UNVERIFIED', reason: 'Keine eindeutige Freigabe für öffentliche Produkte; nicht für Kinder bestimmt.' },
  replicate: { status: 'TRIAL_ONLY', reason: 'Rechte brauchbar, aber kein dauerhaft kostenloser Tarif.' },
  sambanova: { status: 'DENY', reason: 'Kein belastbarer kostenloser Produktions-Tarif; Bereitstellung an Dritte eingeschränkt.' },
  /* Ebenfalls nein (kein Gratis-Produktionstarif, nur Trial/Dev/Evaluation oder Ausschluss für unseren Fall), Stand 17.12.2026:
   * Google Gemini (EWR nur bezahlt, unter 18 verboten), Cohere, Cerebras, NVIDIA NIM, SentioGate, AI21, Nebius,
   * Together, Hyperbolic, Hugging Face, Mistral, OpenAI, Anthropic, DeepSeek, xAI, Z.AI, Kilo Code, GitHub Models,
   * Microsoft Azure/Foundry, Google Vertex, Baidu, ByteDance; nur Trial/Promo: Fireworks, Novita, SiliconFlow,
   * OVHcloud, Alibaba, Tencent, IBM watsonx, Amazon Bedrock, DeepInfra. */
};

/** Modell-Lizenzen, die kommerzielle Nutzung und die Weitergabe der Antworten an unsere Nutzer ohne weitere
 *  Pflichten erlauben. Nicht drin z. B. die Llama-Lizenz (verlangt sichtbares „Built with Llama“ und eigene Nutzungsregeln). */
export const LICENSE_ALLOWLIST = ['Apache-2.0'];

export type Provider = {
  id: string;
  /** Schlüssel in PROVIDER_POLICY. */
  provider: keyof typeof PROVIDER_POLICY;
  kind: 'workers-ai' | 'openai';
  model: string;
  /** Lizenz des Modells. */
  license: string;
  /** Lizenz aus offizieller Quelle (Modellkarte des Herstellers) bestätigt. */
  verified: boolean;
  /** OpenAI-kompatible Adresse (nur `openai`). */
  baseUrl?: string;
  /** Name des Secrets mit dem API-Schlüssel (nur `openai`). */
  keyEnv?: string;
  /** Zusätzliche Felder für die Anfrage, z. B. wie gründlich ein Denk-Modell nachdenkt. */
  extra?: Record<string, unknown>;
  timeoutMs: number;
  note: string;
};

const GROQ = 'https://api.groq.com/openai/v1';

export const PROVIDERS: Provider[] = [
  {
    id: 'groq-gpt-oss-120b', provider: 'groq', kind: 'openai', baseUrl: GROQ, keyEnv: 'GROQ_API_KEY',
    model: 'openai/gpt-oss-120b', license: 'Apache-2.0', verified: true, extra: { reasoning_effort: 'low' }, timeoutMs: 15000,
    note: 'Groq Free (z. B. 100 Anfragen/Tag, 10/Minute). Kein Training mit Eingaben, Zero Data Retention einstellbar. Sehr schnell.',
  },
  {
    id: 'groq-gpt-oss-20b', provider: 'groq', kind: 'openai', baseUrl: GROQ, keyEnv: 'GROQ_API_KEY',
    model: 'openai/gpt-oss-20b', license: 'Apache-2.0', verified: true, extra: { reasoning_effort: 'low' }, timeoutMs: 15000,
    note: 'Groq Free, eigenes Tageslimit, kleineres Modell als Reserve.',
  },
  {
    id: 'groq-qwen3.8-27b', provider: 'groq', kind: 'openai', baseUrl: GROQ, keyEnv: 'GROQ_API_KEY',
    model: 'qwen/qwen3.8-27b', license: 'Apache-2.0', verified: false, extra: { reasoning_effort: 'none' }, timeoutMs: 15000,
    note: 'AUS: Lizenz nur aus Drittquellen (Apache 2.0), Groq verweist auf die Modellkarte. Erst nach Blick auf die offizielle Modellkarte `verified: true` setzen.',
  },
  {
    id: 'cf-gpt-oss-120b', provider: 'cloudflare', kind: 'workers-ai', model: '@cf/openai/gpt-oss-120b', license: 'Apache-2.0', verified: true,
    extra: { reasoning_effort: 'low' }, timeoutMs: 25000,
    note: 'Cloudflare Workers AI (10.000 Neurons/Tag für alle Modelle zusammen, ca. 30 pro Lösung). Nur mit ALLOW_CLOUDFLARE_AI.',
  },
  {
    id: 'cf-gpt-oss-20b', provider: 'cloudflare', kind: 'workers-ai', model: '@cf/openai/gpt-oss-20b', license: 'Apache-2.0', verified: true,
    extra: { reasoning_effort: 'low' }, timeoutMs: 20000, note: 'Cloudflare, kleineres Modell als Reserve. Nur mit ALLOW_CLOUDFLARE_AI.',
  },
  {
    id: 'cf-llama-3.3-70b', provider: 'cloudflare', kind: 'workers-ai', model: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
    license: 'Llama-3.3-Community', verified: true, timeoutMs: 15000,
    note: 'AUS: Llama-Lizenz verlangt „Built with Llama“ in der App und eigene Nutzungsregeln.',
  },
  {
    id: 'sambanova-gpt-oss-120b', provider: 'sambanova', kind: 'openai', baseUrl: 'https://api.sambanova.ai/v1', keyEnv: 'SAMBANOVA_API_KEY',
    model: 'gpt-oss-120b', license: 'Apache-2.0', verified: true, timeoutMs: 15000, note: 'AUS: Anbieter gesperrt (DENY).',
  },
];

/** Whether the policy lets this provider run (status, and for CONDITIONAL the owner's switch). */
export function providerAllowed(p: Provider, env: Record<string, unknown>) {
  const rule = PROVIDER_POLICY[p.provider];
  if (!rule) return false; // defaultDeny
  if (rule.status === 'ALLOW') return true;
  return rule.status === 'CONDITIONAL' && !!rule.enableEnv && String(env[rule.enableEnv] ?? '').toLowerCase() === 'true';
}

/** Whether this exact model passed the licence check. */
export const modelAllowed = (p: Provider) => p.verified && LICENSE_ALLOWLIST.includes(p.license);

/** Why a model is off (or '' when it may run, given its key). For the owner's status page. */
export function blockedReason(p: Provider, env: Record<string, unknown>) {
  const rule = PROVIDER_POLICY[p.provider];
  if (!rule) return 'provider not in allowlist';
  if (!providerAllowed(p, env)) return rule.status === 'CONDITIONAL' && rule.enableEnv ? `${rule.status}: set ${rule.enableEnv}=true after clearance` : rule.status;
  if (!p.verified) return 'model licence not verified';
  if (!LICENSE_ALLOWLIST.includes(p.license)) return `licence ${p.license} not in allowlist`;
  return '';
}
