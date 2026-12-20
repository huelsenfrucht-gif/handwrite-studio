# „Lösen“ – Server (Cloudflare Worker)

Bekommt nur Text (die letzten ca. 2 Minuten einer Aufnahme), findet **alle** darin gestellten Fragen und beantwortet sie kurz.
Nichts wird gespeichert, Logging ist aus.

## Wie es entscheidet: strenge Freigabeliste (seit 20.12.2026)

Grundlage ist die Vertrags- und Produktionsprüfung vom 17.12.2026. **Was nicht ausdrücklich freigegeben ist, läuft nicht**
(`defaultDeny`). Ein Modell läuft nur, wenn Anbieter **und** Modell-Lizenz freigegeben sind (`src/providers.ts`):

| Reihenfolge | Anbieter / Modell | Lizenz | Läuft, wenn … |
|---|---|---|---|
| 1 | Groq `openai/gpt-oss-120b` | Apache 2.0 | `GROQ_API_KEY` gesetzt |
| 2 | Groq `openai/gpt-oss-20b` | Apache 2.0 | `GROQ_API_KEY` gesetzt |
| – | Groq `qwen/qwen3.8-27b` | Apache 2.0 (nur Drittquellen) | **aus**, bis die Lizenz auf der offiziellen Modellkarte bestätigt ist (`verified: true`) |
| 3 | Cloudflare `@cf/openai/gpt-oss-120b` | Apache 2.0 | **nur** mit `ALLOW_CLOUDFLARE_AI = "true"` (wrangler.toml) |
| 4 | Cloudflare `@cf/openai/gpt-oss-20b` | Apache 2.0 | **nur** mit `ALLOW_CLOUDFLARE_AI = "true"` |
| – | Cloudflare Llama 3.3 70B | Llama-Lizenz | **aus** (verlangt „Built with Llama“ in der App) |
| – | SambaNova und alle anderen | – | **aus** |

Anbieter-Status: Groq = ALLOW; Cloudflare = CONDITIONAL (Cloudflare-Dienste laut eigener Regel nicht für unter 16-Jährige –
erst nach Klärung einschalten); Aion Labs = CONDITIONAL, nicht eingebaut (nur Erwachsene); OpenRouter, Typhoon, Ollama Cloud,
Scaleway, LLM7 = UNVERIFIED; Replicate = TRIAL_ONLY; alle übrigen = nein (Gemini, Cohere, Cerebras, NVIDIA NIM, SentioGate,
AI21, Nebius, Together, Hugging Face, Mistral, Bezahlanbieter …). Begründungen stehen in `PROVIDER_POLICY`.

- Stößt ein Anbieter an sein Limit, pausiert er (bei Tageslimits bis Mitternacht UTC) und der nächste übernimmt.
- Je Anbieter nur **ein** Konto – keine Mehrfachkonten oder Schlüssel-Wechsel, um Limits zu umgehen.
- Drei Fehler hintereinander → 2 Minuten Pause (Schutzschalter).
- Stellen viele gleichzeitig dieselbe Anfrage (ganze Klasse), wird nur einmal gefragt.
- Sind alle Kontingente aufgebraucht oder kein Anbieter frei: Meldung „Gerade lösen sehr viele …“ in der App, **nie Kosten**.
- Übersicht (ohne Inhalte, zeigt je Modell `blocked` mit Grund): `https://handwritten-solve.hubertus-viralcut-6cc655.workers.dev/status?key=hw-solve-2026-7f3c9a`

**Wichtig:** Ohne `GROQ_API_KEY` und mit ausgeschaltetem Cloudflare gibt es **keinen** freigegebenen Anbieter – dann
antwortet „Lösen“ immer mit „besetzt“. Vor dem Veröffentlichen also Groq einrichten (unten).

## Wie viele Lösungen am Tag (für alle Nutzer zusammen)

- Groq Free: je Modell eigenes Tageslimit (z. B. 100 am Tag für gpt-oss-120b, dazu gpt-oss-20b) → **ca. 200 am Tag**.
- Nur falls Cloudflare freigeschaltet wird: zusätzlich ca. 330 am Tag (10.000 Neurons, ca. 30 je Lösung).

## Mehr kostenlose Lösungen: Groq einrichten (5 Minuten, ohne Kreditkarte)

1. Auf https://console.groq.com mit dem Firmen-Konto anmelden (Groq verlangt 18+; das ist der Inhaber, nicht die Schüler).
   **Keine Zahlungsmethode hinterlegen** – dann bleibt es beim kostenlosen Kontingent.
2. Unter *Settings → Data Controls* „Zero Data Retention“ einschalten (dann speichert Groq gar nichts).
3. Unter *API Keys* einen Schlüssel erstellen.
4. Im Terminal (der Schlüssel wird abgefragt, nicht im Befehl tippen):
   ```bash
   cd server/solve && npx wrangler secret put GROQ_API_KEY
   ```
5. **Datenschutzerklärung ergänzen** (Abschnitt „Lösen“, nach dem Cloudflare-Absatz; Wortlaut vorher mit dem Inhaber abstimmen), dann pushen:
   > Zur Beantwortung wird die Anfrage an **Groq LLC** (P.O. Box 1778, Mountain View, CA 94042, USA;
   > für Kunden im EWR Groq UK Limited) weitergegeben, die sie ebenfalls in unserem Auftrag verarbeitet (Art. 28 DSGVO).
   > Groq nutzt die Daten nicht zum Training und speichert sie nicht (Zero Data Retention). Die Übermittlung in die USA
   > ist durch die EU-Standardvertragsklauseln im Auftragsverarbeitungsvertrag von Groq abgesichert (Art. 46 DSGVO).
6. Prüfen: die Status-Adresse oben zeigt bei den Groq-Zeilen `"key": "set"`.

## Ein neuer Anbieter oder ein neues Modell

Nur nach allen fünf Prüfungen (kostenloser Produktions-Tarif, öffentliche Drittanbieter-Nutzung, Weitergabe der Antworten,
bestätigte Modell-Lizenz, geeignet für Minderjährige/Unterrichtstext). Ein neuer Anbieter = ein Eintrag in `src/providers.ts` (OpenAI-kompatibel: `baseUrl`, `model`, `keyEnv`), Tests in
`tests/solve.test.ts` ergänzen, Datenschutzerklärung anpassen.

## Kosten: keine

- Cloudflare **Free-Plan** (nie auf „Workers Paid“ hochstufen). Ist das Tageskontingent aufgebraucht, schlagen Anfragen fehl, statt etwas zu kosten.
- Bei Groq keine Zahlungsmethode hinterlegen.

## Veröffentlichen

```bash
cd server/solve
npx wrangler deploy
curl -s https://handwritten-solve.hubertus-viralcut-6cc655.workers.dev/solve -H 'content-type: application/json' -H 'x-handwritten-key: hw-solve-2026-7f3c9a' -d '{"text":"Heute geht es um die Fotosynthese. Was entsteht aus Wasser und Kohlenstoffdioxid?"}'
```
