# „Lösen“ – Server (Cloudflare Worker)

Bekommt nur Text (die letzten ca. 90 Sekunden einer Aufnahme), findet die letzte Frage und beantwortet sie kurz.
Nichts wird gespeichert, Logging ist aus.

## Kosten: keine

- Cloudflare **Free-Plan** (nie auf „Workers Paid“ hochstufen): 10.000 Neurons am Tag für Workers AI.
  Ist das aufgebraucht, schlagen Anfragen fehl, statt etwas zu kosten. Die App sagt dann „Gerade lösen sehr viele …“.
- Groq ist optional (Free-Tier ohne Zahlungsmittel, bessere Antworten): `npx wrangler secret put GROQ_API_KEY`.

## Einrichten (einmalig, mit dem Cloudflare-Konto des Inhabers)

```bash
cd server/solve
npx wrangler login
npx wrangler deploy
```

Die ausgegebene Adresse (z. B. `https://handwritten-solve.<konto>.workers.dev`) in `src/solve.ts` bei `SOLVE.url` eintragen.
Vorher ausprobieren:

```bash
curl -s https://handwritten-solve.<konto>.workers.dev/solve -H 'content-type: application/json' -H 'x-handwritten-key: hw-solve-2026-7f3c9a' -d '{"text":"Heute geht es um die Fotosynthese. Was entsteht aus Wasser und Kohlenstoffdioxid?"}'
```

## Vor der Freigabe

- Datenschutzerklärung (`site/datenschutz.html`) und App-Datenschutzangaben in App Store Connect ergänzen: Text der letzten 90 Sekunden geht an Cloudflare (und ggf. Groq, USA).
- Modelle in `wrangler.toml` (`MODEL`, `FALLBACK_MODEL`) mit echten Unterrichtsfragen prüfen.
