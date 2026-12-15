# „Lösen“ – Server (Cloudflare Worker)

Bekommt nur Text (die letzten ca. 2 Minuten einer Aufnahme), findet **alle** darin gestellten Fragen und beantwortet sie kurz.
Nichts wird gespeichert, Logging ist aus.

## Wie es entscheidet

Alle Anbieter und Modelle stehen in `src/providers.ts`, der Reihe nach:

| Reihenfolge | Anbieter / Modell | Läuft, wenn … |
|---|---|---|
| 1 | Groq `openai/gpt-oss-120b` (sehr schnell) | `GROQ_API_KEY` gesetzt |
| 2 | Cloudflare `@cf/openai/gpt-oss-120b` (Hauptmodell, im Test alle Schulaufgaben richtig, 3–5 s) | immer |
| 3 | Groq `qwen/qwen3.8-27b` | `GROQ_API_KEY` gesetzt |
| 4 | Cloudflare `@cf/meta/llama-3.3-70b-instruct-fp8-fast` | immer |
| 5 | Groq `openai/gpt-oss-20b` | `GROQ_API_KEY` gesetzt |
| 6 | Cloudflare `@cf/openai/gpt-oss-20b` | immer |

- Stößt ein Anbieter an sein Limit, pausiert er (bei Tageslimits bis Mitternacht UTC) und der nächste übernimmt.
- Drei Fehler hintereinander → 2 Minuten Pause (Schutzschalter).
- Stellen viele gleichzeitig dieselbe Anfrage (ganze Klasse), wird nur einmal gefragt.
- Sind alle Kontingente aufgebraucht: Meldung „Gerade lösen sehr viele …“ in der App, **nie Kosten**.
- Übersicht (ohne Inhalte): `https://handwritten-solve.hubertus-viralcut-6cc655.workers.dev/status?key=hw-solve-2026-7f3c9a`
  (zeigt nur die gerade antwortende Server-Instanz; Verbrauch insgesamt: Cloudflare-Dashboard → AI → Workers AI).

## Wie viele Lösungen am Tag (für alle Nutzer zusammen)

- Cloudflare Free-Plan: 10.000 Neurons am Tag, eine Lösung braucht ca. 30 → **ca. 330 am Tag**.
- Mit Groq (kostenlos): pro Modell eigenes Tageslimit (laut Groq z. B. 100 am Tag für gpt-oss-120b) → **ca. 200–300 mehr**.

## Mehr kostenlose Lösungen: Groq einrichten (5 Minuten, ohne Kreditkarte)

1. Auf https://console.groq.com mit dem Firmen-Konto anmelden (Groq verlangt 18+; das ist der Inhaber, nicht die Schüler).
   **Keine Zahlungsmethode hinterlegen** – dann bleibt es beim kostenlosen Kontingent.
2. Unter *Settings → Data Controls* „Zero Data Retention“ einschalten (dann speichert Groq gar nichts).
3. Unter *API Keys* einen Schlüssel erstellen.
4. Im Terminal (der Schlüssel wird abgefragt, nicht im Befehl tippen):
   ```bash
   cd server/solve && npx wrangler secret put GROQ_API_KEY
   ```
5. **Datenschutzerklärung ergänzen** (Abschnitt „Lösen“, nach dem Cloudflare-Absatz), dann pushen:
   > Ist der Dienst von Cloudflare ausgelastet, wird die Anfrage an **Groq LLC** (P.O. Box 1778, Mountain View, CA 94042, USA;
   > für Kunden im EWR Groq UK Limited) weitergegeben, die sie ebenfalls in unserem Auftrag verarbeitet (Art. 28 DSGVO).
   > Groq nutzt die Daten nicht zum Training und speichert sie nicht (Zero Data Retention). Die Übermittlung in die USA
   > ist durch die EU-Standardvertragsklauseln im Auftragsverarbeitungsvertrag von Groq abgesichert (Art. 46 DSGVO).
6. Prüfen: die Status-Adresse oben zeigt bei den Groq-Zeilen `"key": "set"`.

## Geprüft und bewusst nicht eingebaut (Stand 15.12.2026)

| Anbieter | Grund |
|---|---|
| Google Gemini (kostenlos) | Kostenlose Stufe: Daten zur Produktverbesserung, menschliche Prüfer; im EWR nur bezahlt; unter 18 verboten |
| Cerebras | Kein dauerhaft kostenloses Kontingent (nur 30-Tage-Testguthaben mit Kreditkarte) |
| Mistral | Keine kostenlose API mehr |
| SambaNova | 20 am Tag, Training/Speicherdauer nicht eindeutig – in `providers.ts` vorbereitet, aber `allowed: false` |
| OpenRouter-Gratismodelle, Z.AI, LLM7, Kilo Code, Typhoon, Aion Labs u. a. | wechselnde Unteranbieter, unklare Speicherung/Training oder Sitz außerhalb EU/DPF – nicht für Schülerdaten |
| Bezahlanbieter (OpenAI, Anthropic, Together, Fireworks, DeepInfra …) | würden Kosten verursachen |
| Mehrere Cloudflare-/Groq-Konten | Umgehung von Limits, verstößt gegen die Bedingungen |

Ein neuer Anbieter = ein Eintrag in `src/providers.ts` (OpenAI-kompatibel: `baseUrl`, `model`, `keyEnv`), Tests in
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
