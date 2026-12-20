import { beforeEach, describe, expect, it, vi } from 'vitest';

const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v); }, removeItem: (k: string) => { mem.delete(k); } };
const { addCoin, coinCount, COIN_PACKS } = await import('../src/coins');
const { chargeSolve, nextCost, recentText, rememberSolve, solveHistory, SOLVE } = await import('../src/solve');
const worker = await import('../server/solve/src/index');
const policy = await import('../server/solve/src/providers');

describe('coin shop', () => {
  beforeEach(() => mem.clear());
  it('offers 1 → 1, 3 → 5 and 5 → 10 coins', () => {
    expect(COIN_PACKS).toEqual([{ ads: 1, coins: 1 }, { ads: 3, coins: 5 }, { ads: 5, coins: 10 }]);
  });
  it('adds a whole bonus at once', () => {
    addCoin(1); addCoin(1); addCoin(1); expect(addCoin(2)).toBe(5);
    expect(addCoin(-3)).toBe(5);
  });
});

describe('Lösen: costs', () => {
  beforeEach(() => mem.clear());
  it('two free a day, then one coin for every two answers (paid with the first)', () => {
    expect(SOLVE.freePerDay).toBe(2); expect(SOLVE.solvesPerCoin).toBe(2);
    for (let i = 0; i < 2; i++) { expect(nextCost()).toBe('free'); chargeSolve('free'); }
    expect(nextCost()).toBe('none');
    addCoin(1);
    expect(nextCost()).toBe('coin'); chargeSolve('coin');
    expect(coinCount()).toBe(0);
    expect(nextCost()).toBe('paid'); chargeSolve('paid');
    expect(nextCost()).toBe('none');
  });
  it('starts fresh the next day but keeps a half-used coin', () => {
    mem.set('hs-solve', JSON.stringify({ day: '2020-1-1', used: 9, paid: 1 }));
    expect(nextCost()).toBe('free');
    for (let i = 0; i < 3; i++) chargeSolve('free');
    expect(nextCost(0)).toBe('paid');
  });
});

describe('Lösen: history', () => {
  beforeEach(() => mem.clear());
  it('keeps every answer in order, at most 30, and skips broken entries', () => {
    expect(solveHistory()).toEqual([]);
    rememberSolve([{ question: 'Was ist 2+2?', answer: '4' }]);
    rememberSolve([{ question: 'Hauptstadt von Frankreich?', answer: 'Paris' }]);
    expect(solveHistory().map(e => e.items[0].answer)).toEqual(['4', 'Paris']);
    for (let i = 0; i < 40; i++) rememberSolve([{ question: `F${i}`, answer: `A${i}` }]);
    const list = solveHistory();
    expect(list).toHaveLength(30); expect(list.at(-1)!.items[0].answer).toBe('A39');
    mem.set('hs-solve-history', '[{"at":"x"},null,{"at":"y","items":[{"question":"q","answer":"a"}]}]');
    expect(solveHistory()).toHaveLength(1);
  });
});

describe('Lösen: only the last 2 minutes', () => {
  it('sends passages that end inside the window plus what is still being recognised', () => {
    const text = recentText({ duration: 300, passages: [{ start: 0, end: 100, text: 'Alt.' }, { start: 100, end: 215, text: 'Fast weg.' }, { start: 215, end: 290, text: 'Was entsteht bei der Fotosynthese?' }], volatile: 'Na, wer weiß es' });
    expect(text).toBe('Fast weg. Was entsteht bei der Fotosynthese? Na, wer weiß es');
  });
});

describe('Lösen: server', () => {
  it('reads question and answer, also with extra words', () => {
    expect(worker.parseAnswer('FRAGE: Was ist 2+3?\nANTWORT: 5')).toMatchObject({ question: 'Was ist 2+3?', answer: '5', found: true });
    expect(worker.parseAnswer('<think>hm</think>**QUESTION:** Why?\n**ANSWER:** Because.\nSecond line')).toMatchObject({ question: 'Why?', answer: 'Because.\nSecond line', found: true });
    const two = worker.parseAnswer('FRAGE: Was ist 12·12?\nANTWORT: 144\n\nFRAGE: Wurzel aus 81?\nANTWORT: 9');
    expect(two.items).toEqual([{ question: 'Was ist 12·12?', answer: '144' }, { question: 'Wurzel aus 81?', answer: '9' }]);
    expect(two).toMatchObject({ question: '', found: true, answer: '1. Was ist 12·12?\n144\n\n2. Wurzel aus 81?\n9' });
    expect(worker.parseAnswer('FRAGE: KEINE\nANTWORT: -').found).toBe(false);
    expect(worker.parseAnswer('FRAGE:\nANTWORT:').found).toBe(false);
  });
  it('rejects broken requests and trims long text', () => {
    expect(worker.cleanRequest(null)).toBeNull();
    expect(worker.cleanRequest({ text: 'kurz' })).toBeNull();
    const r = worker.cleanRequest({ text: 'a '.repeat(5000), lang: 'x;drop', subject: 'Bio<script>' })!;
    expect(r.text.length).toBeLessThanOrEqual(5000); expect(r.lang).toBe('de'); expect(r.subject).toBe('Bioscript');
  });
  it('falls back to the next free model and never calls two at once', async () => {
    worker.resetHealth();
    const calls: string[] = [];
    const env = { ALLOW_CLOUDFLARE_AI: 'true', AI: { run: vi.fn(async (model: string) => { calls.push(model); if (calls.length === 1) throw new Error('quota'); return { response: 'FRAGE: Wer?\nANTWORT: Bismarck.' }; }) } };
    expect(await worker.solve(env, { text: 'Wer wurde 1871 Kanzler?', lang: 'de' })).toMatchObject({ question: 'Wer?', answer: 'Bismarck.', found: true });
    expect(calls).toEqual(['@cf/openai/gpt-oss-120b', '@cf/openai/gpt-oss-20b']);
  });
  it('follows the strict allowlist: Groq only, Cloudflare only with the switch, never unverified models or other providers', async () => {
    worker.resetHealth();
    const order = (env: Record<string, unknown>) => worker.usable({ AI: { run: async () => ({}) }, ...env }).map(p => p.id);
    expect(order({})).toEqual([]);
    expect(order({ GROQ_API_KEY: 'k', SAMBANOVA_API_KEY: 'k' })).toEqual(['groq-gpt-oss-120b', 'groq-gpt-oss-20b']);
    expect(order({ GROQ_API_KEY: 'k', ALLOW_CLOUDFLARE_AI: 'false' })).toEqual(['groq-gpt-oss-120b', 'groq-gpt-oss-20b']);
    expect(order({ GROQ_API_KEY: 'k', ALLOW_CLOUDFLARE_AI: 'true' })).toEqual(['groq-gpt-oss-120b', 'groq-gpt-oss-20b', 'cf-gpt-oss-120b', 'cf-gpt-oss-20b']);
    expect(policy.POLICY).toMatchObject({ defaultDeny: true, allowPaidFallback: false, allowTrialProviders: false, allowUnverifiedModels: false, allowMultiAccountQuotaBypass: false });
    // Every model that can run is verified, has an allowed licence and belongs to an ALLOW (or switched-on CONDITIONAL) provider.
    for (const p of policy.PROVIDERS) {
      if (!policy.modelAllowed(p)) expect(order({ GROQ_API_KEY: 'k', SAMBANOVA_API_KEY: 'k', ALLOW_CLOUDFLARE_AI: 'true' })).not.toContain(p.id);
      expect(policy.PROVIDER_POLICY[p.provider]).toBeTruthy();
    }
    expect(policy.providerAllowed({ ...policy.PROVIDERS[0], provider: 'unknown' }, {})).toBe(false);
    expect(worker.status({ AI: { run: async () => ({}) } }).find(s => s.id === 'cf-llama-3.3-70b')?.on).toBe(false);
  });
  it('rests a provider after its daily limit until the reset', async () => {
    worker.resetHealth();
    const order = (env: Record<string, unknown>) => worker.usable({ AI: { run: async () => ({}) }, ALLOW_CLOUDFLARE_AI: 'true', ...env }).map(p => p.id);
    const seen: string[] = [];
    const env = { ALLOW_CLOUDFLARE_AI: 'true', AI: { run: vi.fn(async (model: string) => { seen.push(model); if (model.includes('120b')) throw new Error('4006: you have used up your daily free allocation of 10,000 neurons'); return { response: 'FRAGE: Was ist 2+2?\nANTWORT: 4' }; }) } };
    expect((await worker.solve(env, { text: 'Was ist zwei plus zwei?', lang: 'de' })).answer).toBe('4');
    expect(order({})).toEqual(['cf-gpt-oss-20b']);
    seen.length = 0; await worker.solve(env, { text: 'Was ist zwei plus zwei?', lang: 'de' });
    expect(seen).toEqual(['@cf/openai/gpt-oss-20b']);
  });
  it('shares one answer between identical requests at the same moment', async () => {
    worker.resetHealth();
    let n = 0; const env = { ALLOW_CLOUDFLARE_AI: 'true', AI: { run: async () => { n++; await new Promise(r => setTimeout(r, 20)); return { response: 'FRAGE: A?\nANTWORT: B' }; } } };
    const r = { text: 'Was ist A eigentlich genau?', lang: 'de', subject: '' };
    await Promise.all([worker.solveShared(env, r), worker.solveShared(env, r), worker.solveShared(env, r)]);
    expect(n).toBe(1);
  });
  it('answers 503 when every free quota is used up, 403 without the app key', async () => {
    worker.resetHealth();
    const env = { APP_KEY: 'k', ALLOW_CLOUDFLARE_AI: 'true', AI: { run: async () => { throw new Error('quota'); } } };
    const req = (key: string) => new Request('https://x/solve', { method: 'POST', headers: { 'x-handwritten-key': key, 'content-type': 'application/json' }, body: JSON.stringify({ text: 'Was ist Photosynthese genau?' }) });
    expect((await worker.default.fetch(req('falsch'), env)).status).toBe(403);
    expect((await worker.default.fetch(req('k'), env)).status).toBe(503);
  });
});
