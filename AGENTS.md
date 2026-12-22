# Handwritten – Arbeitsanleitung für KI-Assistenten (Codex, Claude & Co.)

Kanonisches Projekt für App und App Store: `/Users/hubertus/Entwicklung/handwrite-studio`. Ältere Kopien unter `Documents/Codex` sind keine Release-Quelle.

Diese Datei beschreibt den **aktuellen** Stand. Bei Widersprüchen zu älteren Dateien (z. B. `docs/`, `ADSENSE_SETUP.md`) gilt diese Datei.

## Was ist Handwritten?

Eine **iPad-App** (Capacitor + React + TypeScript, Querformat), die getippten Text in der eigenen Handschrift schreibt, Arbeitsblätter ausfüllt und Unterricht transkribiert. Dazu gehört eine **statische Info-Website**.

- Website (live): https://huelsenfrucht-gif.github.io/handwrite-studio/
- Repository: https://github.com/huelsenfrucht-gif/handwrite-studio (Branch `main`)
- Bundle-ID: `de.vonhuelsen.handwritten`, App-Name „Handwritten“, iOS ab 16.0
- Sprache der Nutzer: Deutsch (Hauptsprache), Englisch wählbar

## Verbindliche Produktregeln

1. **100 % kostenlos, nur durch Werbung finanziert** (Google AdMob). Kein Abo, keine In-App-Käufe, keine Bezahlversion.
2. **Werbung lässt sich nicht abschalten.** Vor dem Schreiben in Handschrift, vor dem Start einer Transkription, vor dem Start einer KI-Analyse, vor einer neuen Handschrift und beim Speichern/Laden einer Sicherung versucht die App eine Vollbild-Werbung (Interstitial) **ohne Auswahl** zu zeigen (`adBreak` in `src/AdChoice.tsx`). Wenn AdMob keine Anzeige liefern kann, läuft die Aktion trotzdem weiter; das gilt auch für öffentliche Builds während der AdMob-Prüfung. Nur Xcode-Builds (Debug) verwenden Google-Testanzeigen; der App Store zeigt echte Werbung (Apple lehnte sichtbare Testanzeigen als „Beta-Funktion“ ab, Richtlinie 2.2). TestFlight-Builds (und damit auch die App-Prüfung) zeigen keine Werbung (`PAUSE_TESTFLIGHT_ADS` in `src/nativeAds.ts`, vom Inhaber so gewünscht); nur die App-Store-Version zeigt Werbung. Einwilligung und Tracking-Abfrage laufen auch in TestFlight. Eigene iPads deshalb in AdMob als Testgeräte eintragen und nie auf echte Anzeigen tippen. Wer in Googles Einwilligung ablehnt, wird nicht zusätzlich nach App-Tracking gefragt. **Jede Werbung startet stumm** (`mute()` in `src/nativeAds.ts`, vor jeder Anzeige erneut) – die App wird im Unterricht genutzt. Keine Belohnungsvideos erzwingen: Google erlaubt sie nur, wenn der Nutzer sie freiwillig wählt. Es gibt keine werbefreie Zeit. **Münzen** (`src/coins.ts`, `src/CoinSheet.tsx`, vom Inhaber so gewünscht): Wer freiwillig eine Werbung mit Prämie ansieht („Münzen“ in der Taskleiste unten), bekommt 1 Münze aufs Münzkonto; das Münz-Fenster ist ein kleiner Shop mit Mengenrabatt (`COIN_PACKS`: 1 Werbung → 1, 3 → 5, 5 → 10 Münzen, die Werbungen laufen nacheinander, jede bringt sofort 1 Münze, der Bonus kommt am Ende; wer abbricht, behält die bisherigen Münzen, vom Inhaber so gewünscht) (ohne Obergrenze, keine Serien/Ränge – vom Inhaber so gewünscht: einfach wie ein Konto aufladen; nur auf dem Gerät, `hs-coins`, Zähler gesammelt/gespart in `hs-coin-stats`, nicht in der Sicherung). Vor jeder Werbestelle löst `adBreak` automatisch eine Münze ein statt der Werbung (Meldung „Münze eingelöst …“); ohne Münzen kommt die Werbung wie bisher. Die Prämien-Anzeigenblöcke („Handwritten – Münze (Prämie)“ in AdMob, iOS und Android, seit 1.0.11 eingetragen) stehen in `ADMOB.rewardedId`/`androidRewardedId` (`src/nativeAds.ts`); wären sie leer, ist die Münzen-Funktion in App-Store-Builds ausgeblendet (Xcode-Builds nutzen Googles Test-Anzeige, TestFlight gibt die Münze ohne Werbung). Stufe 3/4 (Verbindungen, Feinschliff) wird nach einem Anzeigenversuch freigeschaltet. Ausnahme: Während der geführten Tour kommt keine Werbung (Schreiben-Schritt). Wer im letzten Tour-Schritt „Handschrift einrichten“ antippt, bekommt davor wieder eine Werbung (vom Inhaber so gewünscht).
3. **Die App braucht eine Internetverbindung** (WLAN oder mobile Daten), damit Werbung geladen werden kann. Ohne Verbindung zeigt `src/OfflineGate.tsx` eine Sperre. Eine **laufende Aufnahme wird nie abgebrochen**, die Sperre kommt erst danach.
4. **Inhalte bleiben auf dem iPad:** Texte, Handschriften, Fotos und Aufnahmen werden nur auf dem Gerät verarbeitet, nichts wird hochgeladen. Ausnahme (vom Inhaber so entschieden, Dezember 2026): Beim Start einer KI-Analyse wird nur das **Thema** in der Wikipedia nachgeschlagen (`Reference` in `LessonAnalyzer.swift`), der Artikel hilft dem Modell bei Namen, Rollen und Schreibweisen; das Transkript bleibt auf dem Gerät. Zweite Ausnahme (vom Inhaber so entschieden, Dezember 2026): **„Lösen“** im Aufnahme-Balken schickt nur den Text der letzten ca. 2 Minuten (kein Ton) an unseren Cloudflare Worker (`server/solve`, Free-Plan, kein Weg zu Kosten; Groq optional als Secret), der alle darin gestellten Fragen findet und kurz beantwortet; nichts wird gespeichert. Vor der ersten Nutzung ein Hinweis (`hs-solve-ok`). Jede Antwort wird auf dem Gerät gemerkt (`hs-solve-history`, die letzten 30); im Lösen-Fenster blättert man mit ‹ › oder durch Wischen nach links/rechts zu älteren und neueren Lösungen. Auch im Kontrollzentrum (ab iPadOS 18, `SolveControl`/`SolveIntent`, läuft im App-Prozess über `SolveNative` in `HandwriteNativePlugin.swift`): Antwort kommt als stille Mitteilung von oben, in jeder App; die Web-App gibt Server, Zustimmung, Tageszähler und Münzen per `solveSync` weiter und bucht die Kosten danach über `solveTake`. KI-Anbieter nur nach **strenger Freigabeliste** (`server/solve/src/providers.ts`, `defaultDeny`, vom Inhaber nach der Vertragsprüfung vom 17.12.2026 so gewünscht): Anbieter-Status (`PROVIDER_POLICY`) und bestätigte Modell-Lizenz (`LICENSE_ALLOWLIST`, nur Apache 2.0) müssen beide passen. Freigegeben ist nur Groq (gpt-oss-120b, gpt-oss-20b; braucht `GROQ_API_KEY`, ca. 200 Lösungen am Tag für alle zusammen); Cloudflare Workers AI ist bedingt (nicht für unter 16, erst nach Klärung mit `ALLOW_CLOUDFLARE_AI = "true"` in `wrangler.toml`); Llama (Lizenz) und alle übrigen Anbieter sind aus; neue Modelle nie automatisch freigeben; Übersicht `GET /status?key=…`. Kosten (vom Inhaber so gewünscht): 2 Lösungen am Tag kostenlos, danach 1 Münze je 2 Lösungen, bezahlt bei der ersten der beiden (`src/solve.ts`, `hs-solve`); findet der Server keine Frage, kostet es nichts; ohne Münzen gesperrt, nie Werbung während der Aufnahme. Server läuft im Cloudflare-Konto des Inhabers (`SOLVE.url`, workers.dev); leer gelassen wäre der Knopf ausgeblendet (Browser-Vorschau ohne Server: `?solve` mit Beispielantwort). Einzige Downloads: Werbung, Apples eigene Sprachpakete über das System und – einmalig, nur im WLAN, erst wenn man „KI-Analyse“ antippt – das KI-Modell (Qwen3.5-4B, ca. 2,7 GB, vom Inhaber so entschieden; bis 1.0.9 Qwen3.5-2B, das alte Modell wird beim Start gelöscht; Entitlement „increased-memory-limit“).
5. **Keine Markennamen in der Oberfläche**, außer wo technisch nötig (Dateiformat „.goodnotes“ im Export mit Marken-Hinweis).
6. Werbung nie mitten beim Schreiben oder Aufnehmen, immer davor; immer ohne Ton.
7. Unter 16 (Schalter in den Einstellungen): nur nicht-personalisierte Werbung, keine Tracking-Abfrage.
8. Design „Mandarine & Sonne“ (seit Dezember 2026, vom Inhaber gewünscht: bunter, verspielter, gamifiziert, aber übersichtlich; **kein Lila/Violett**, vom Inhaber ausdrücklich abgelehnt): Hauptfarbe Mandarine `#ff5a36` (Verlauf `--hs-grad` bis `#ff9f1c`) für Knöpfe und Hervorhebungen, Seitenleiste/Tab-Leiste dunkles Schiefergrau `#1c2230`→`#141922`, Tinte `#22201f`, Hintergrund `#fff8f1`, Linien `#f3e6d8`/`#e6cfb9`, gedämpfter Text `#7a6a5f`, Sonne/Münzen/Markierung `#ffc83d`/`#fff2c9`, dazu Koralle/Minze nur für kleine Symbol-Kreise; Aufnahme-Rot `#e5484d` (nur dafür). Serifen-Überschriften (`--hs-serif`). Karten, Knöpfe und Fenster rund mit ganz dezentem hellem Rand (`--hs-outline`) und weichem Schatten (`--hs-pop`), Knöpfe als Pillen; keine dicken dunklen Umrisse und kein 3D-Effekt in der App (vom Inhaber abgelehnt); Fenster haben nur eine feine, etwas sichtbarere Linie (`--hs-soft-line`), Knöpfe keinen Umriss; den kräftigen Cartoon-Rahmen (`--hs-ink-line`, fester Schatten) haben nur das Startfenster „Neues Transkript“ und das Münz-Fenster (vom Inhaber so gewünscht); Mandarine als eine klare Farbe ohne Verläufe (`--hs-grad` ist einfarbig; nur die Münz-Box hat einen Verlauf), Flächen eher weiß/hellgrau statt Beige (`--hs-bg`/`--hs-soft` neutral), Orange nur für die wichtigste Aktion (z. B. Schreiben, „+ Neu“, Aufnahme starten, Werbung ansehen) – Exportieren, Auswahl, Werkzeuge, Zoom, Tab-X, „Einrichtung fortsetzen“ und das Münz-Fenster sind neutral, damit der Bildschirm im Unterricht nicht auffällt (vom Inhaber so gewünscht), Einstellungen ruhig (weißes Fenster, Bereiche ohne Rand); die Münz-Box auf der Startseite bleibt ohne Umriss. **Startseite (seit Dezember 2026, vom Inhaber gewünscht: „so übersichtlich wie möglich“):** keine Seitenleiste, keine Suche, kein „+ Neu“-Menü und keine Münz-Karte mehr, sondern eine Taskleiste unten (`TabBar` in `src/Library.tsx`): Dokumente, Transkripte, Handschrift, in der Mitte ein großes Plus (neues Blatt), Mitschreiben, Münzen (mit Zähler), Einstellungen; auf dem iPhone nur Symbole. Ordner stehen als Ordner-Kachel im selben Raster wie die Dokumente (zuerst), neuer Ordner über das Ordner-Symbol oben rechts; Favoriten sind ein Filter („Nur Favoriten“). Transkripte stehen nicht mehr in „Dokumente“, sondern nur unter „Transkripte“. Im Studio links: Text-Karte (kein Mathe-Zeichen-Knopf mehr, vom Inhaber so gewünscht: Formeln fügt man ein oder tippt Kürzel; die Demo-Schrift kann alle Mathe-Zeichen schreiben, `mathForms` in `src/demo.ts`, sie gelten nie als fehlend), darunter „Aussehen“ (Handschrift, Stiftfarbe, Papier) und zugeklappt „Mehr Einstellungen“ (Größe, Abstände, Ränder, Unordentlichkeit). Die Schicht steht am Ende von `src/theme.css` („Mandarine & Sonne“). Maskottchen **Klecks** (türkiser Tintenklecks, `src/Mascot.tsx`, Stimmungen happy/listen/think/cheer/sleep) bei Münzen, Mitschreiben, KI-Analyse, leerer Transkript-Liste, Willkommenskarte und Tour. Das App-Symbol bleibt das bisherige (vom Inhaber so gewünscht).
9. Immer im **iPad-Querformat** testen, Hochformat darf nicht kaputtgehen.

## Projektstruktur

| Pfad | Inhalt |
|---|---|
| `src/App.tsx` | Haupt-App: Studio (Text → Handschrift), Arbeitsblätter, Export, Modals. Sehr lange Zeilen. Übersetzungsfunktion heißt dort `tr()`. |
| `src/Library.tsx` | Startseite/Bibliothek: Taskleiste unten (`TabBar`), Ordner-Kacheln im Raster, Ordner (Name/Farbe oben auf der Ordnerseite), Drag & Drop (gedrückt halten), Menüs |
| `src/LectureSheet.tsx` | „Mitschreiben“ (früher „Transkribieren“, intern weiter „lecture/Transkript“): Startfenster; während einer Aufnahme gibt es **kein Live-Fenster**, nur den Balken oben (rotes Quadrat = beenden) und in „Mitschreiben“ die Liste mit der laufenden Aufnahme. Beenden führt direkt zum Ergebnis (Transkript, Tonaufnahme löschen) mit dem Knopf „KI-Analyse“ unten rechts (gesperrt, bis ein Thema eingetragen ist). Oben: „Gespeichert in „Dokumente““, Kopieren, Löschen (Mülleimer, einziger Weg zum Verwerfen) und „Weiter“ (übernehmen/exportieren – speichert, verwirft nie). Auf dem iPhone sind Kopieren/Löschen nur Symbole. Mit KI-Analyse gibt es die Reiter „Transkript“/„KI-Analyse“; Kopieren nimmt den gerade gezeigten Reiter. Der Aufnahme-Balken oben hat einen Kopier-Knopf (Text bis jetzt). Im Endbildschirm rechts „Aufnahme fortsetzen“: nimmt im selben Transkript weiter auf (`continueId` in `start`, neuer Text kommt unten dazu, auch nach Speichern/KI-Analyse; die Analyse heißt dann „älterer Stand“ – `analysisStale`; die neue Tondatei enthält nur den neuen Teil, `audioOffset`). |
| `ios/App/App/LessonAnalyzer.swift` | KI-Analyse: lokales Modell über llama.cpp (`ios/App/Frameworks/llama.framework`, nur Gerät, schwach gelinkt; im Simulator nicht verfügbar). Modell-Download `AIModel` (Hintergrund-Download, nur WLAN, SHA-256-Prüfung, `Application Support/Models`). Passt die Stunde in den Kontext (20.480 Tokens, ca. 15.000 Wörter), liest das Modell sie in einem Durchgang; Termine/Hausaufgaben kommen aus einem eigenen kurzen Durchgang über die passenden Sätze (`dateExcerpt`), sonst erfindet das Modell Details. Danach prüft das Modell jede Aussage einzeln gegen die passenden Stellen im Transkript (`check`, `Evidence`; gefragt wird nur „falsch oder in Ordnung“ – die frühere strenge Ja/Nein-Prüfung warf die Hälfte der richtigen Punkte raus; Zahlen, die nicht im Transkript stehen, fliegen immer raus), Termine noch einmal eigens (`checkDates`), und die „Zusammenfassung“ wird aus den geprüften Punkten neu geschrieben (`summary`). Zum Schluss korrigiert ein Durchgang Rechtschreibung, Grammatik und falsche Namen/Rollen anhand des Lexikon-Artikels (`proofread`; ändert er Aufbau oder Länge deutlich, bleibt der alte Text). Akku: gleicher Anfang des Prompts wird wiederverwendet (`lastPrompt`, KV-Cache), Rechnung auf der GPU. Längere Stunden: abschnittsweise Notizen → verdichten → Ergebnis. Läuft weiter, wenn man das Transkript verlässt (Fortschritt unten rechts, `AnalysisPill`), im Hintergrund ab iPadOS 26 über `BGContinuedProcessingTask` (`AnalysisBackground`), sonst pausiert sie dort. App-Ziel ab iOS 16.4 (wegen llama.framework). Kein Apple Intelligence (vom Inhaber so gewünscht). Ergebnis bewusst ausführlich, Vorbild war eine Perplexity-Auswertung (vom Inhaber so gewünscht): „Zusammenfassung“, „Aufgaben und Termine“, „Die Stunde im Detail“ (Themen mit **Stichwort:**-Punkten, Organisatorisches wie Gruppeneinteilung bleibt draußen), „Wichtige Begriffe“, „Vorbereitung auf die nächste Stunde“ (Mögliche Klausurfragen, Teste dich selbst, Nicht vergessen). Formeln als Unicode (π, ², ∫); was doch als LaTeX kommt, wandelt `src/mathText.ts` um. Testen auf dem Mac: `Runner` lässt sich mit llama.framework (macOS) und einem kleinen `main.swift` als Kommandozeilenprogramm bauen (`trace` zeigt jeden Zwischenschritt). Die Analyse wird im Transkript gespeichert (auch im Dokument in „Dokumente“). Private Gespräche (Schüler untereinander, Freizeit) und Ermahnungen lässt die KI weg, alles, was zum Unterricht gehören könnte, bleibt drin (`offTopic`, vom Inhaber so gewünscht). Unfertige letzte Zeilen werden nur abgeschnitten, wenn das Modell an die Token-Grenze kam (`hitLimit`). |
| `ios/App/App/SampleLecture.swift` | Nur Debug: Beispieltranskript (Biologie-Doppelstunde, ca. 10.000 Wörter) zum Testen der KI-Analyse |
| `src/lecture.ts` | Typen und Capacitor-Plugin-Schnittstelle `LectureRecorder` |
| `src/LevelSheet.tsx`, `src/Training.tsx`, `src/levels.ts` | Handschrift-Einrichtung in 4 Stufen (Grundschrift, Zahlen & Zeichen, Verbindungen, Feinschliff; intern ids 1, 2, 4, 5, angezeigt wird `num`). Die frühere Stufe „Schreibrhythmus“ (drei Sätze) wurde in 1.0.4 entfernt; Buchstaben eines Wortes werden immer verbunden, alte `rhythm`-Daten löscht `validateLibrary` beim Laden. Nach jeder Stufe geht es ins Stufenmenü, nicht ins Studio. Nur Stufe 1 ist nötig, das Stufenmenü sagt das ausdrücklich (2–4 „freiwillig“). `Training` speichert jeden Buchstaben sofort (kein Speichern-Knopf, „Wird automatisch gespeichert“), passt ohne Scrollen auf den Bildschirm (Zeichenraster links, Schreibfeld rechts) und hat einen Verbessern-Modus (Stufenmenü → „Buchstaben einzeln verbessern“: jedes Zeichen antippen, Versionen ansehen/löschen/neu schreiben). |
| `src/Tour.tsx` | Geführte Tour durch die echte App (iPad und iPhone; `hs-tutorial-done`, Tour-Stand `hs-tour-version` in `src/Tutorial.tsx`: wird `TOUR_VERSION` erhöht, sehen bisherige Nutzer nach dem Update eine Karte „Neu in Handwritten“ und die Tour): ein Element ist hell, der Rest abgedunkelt; Schritte mit `click` gehen weiter, wenn man das markierte Element antippt. Beim ersten Start kommt zuerst eine Willkommenskarte (`Tutorial` mit `welcome`, Knopf „Rundgang starten“), danach die Tour; beim ersten Start lässt sie sich **nicht überspringen** (`required`: kein ✕, kein Escape), über „Hilfe“/„So funktioniert’s“ schon. Schritte stehen in `tourSteps` in `src/App.tsx` (Ziele über `data-tour`/CSS): u. a. Schreiben (ohne Werbung), Exportieren (Knopf antippen, dann die Export-Möglichkeiten im offenen Dialog), und nach „Mitschreiben“ ein Durchgang durch ein **Beispiel-Transkript mit Beispiel-KI-Analyse** (`src/TourLecture.tsx`, Schritte `tr-…`; zeigt den echten Endbildschirm `Review`, speichert/löscht nichts, ruft nichts Natives auf). Danach Einstellungen (Neue Dokumente, Sicherung, Lehrer-Knopf, Hilfe). Auf schmalen Bildschirmen klappt die Tour die Seitenleiste über das Ereignis `hs-sidebar` aus, auf dem iPhone wechselt sie zwischen Text und Blatt. Der letzte Schritt bietet (nur iPad, ohne fertige Handschrift) „Handschrift einrichten“ und verweist auf „Widgets ansehen“. Meldungen (sonner) liegen während der Tour darunter (`html.touring`). |
| `src/Tutorial.tsx` | Bildkarten-Einführung: auf dem iPhone beim ersten Start; auf dem iPad nur noch für Dinge außerhalb der App (`only={['widgets','share','go']}`: Widgets & Lehrer-Knopf mit App-Auswahl, Teilen aus Fotos) |
| `src/SettingsSheet.tsx` | Einstellungen (Bereichsleiste links, Sprache, Sicherung, Werbung) |
| `src/OfflineGate.tsx` | Internet-Pflicht (Capacitor Network) |
| `src/solve.ts`, `src/SolvePanel.tsx`, `server/solve/` | „Lösen“ während der Aufnahme (siehe Produktregel 4): Kosten/Tageszähler, Fenster unter dem Aufnahme-Balken, Cloudflare Worker (Deploy: `cd server/solve && npx wrangler deploy`, danach URL in `SOLVE.url`) |
| `src/coins.ts`, `src/CoinSheet.tsx`, `src/Mascot.tsx` | Münzkonto statt Werbung (siehe Produktregel 2): Münzen-Knopf mit Zähler in der Taskleiste, Fenster überall über `openCoins()` (`CoinHost`) mit Klecks, Kontostand, „gesammelt“/„Werbungen gespart“. Einmal am Tag nach einer Werbung Hinweis auf Münzen (`hs-coin-nudge`, `src/AdChoice.tsx`). „−1“ am Schreiben-Knopf. Tour-Schritt `coins`. Maskottchen Klecks in `Mascot.tsx` |
| `src/nativeAds.ts` | AdMob: eigene App-/Interstitial-IDs, Einwilligung, stumme Vollbild-Werbung. TestFlight-Version 1.0 ist im AdMob-Konto im Testmodus; diesen erst zur öffentlichen Freigabe deaktivieren. |
| `src/i18n.ts`, `src/i18n.en.ts` | Übersetzung (siehe unten) |
| `src/engine.ts` | Layout der Handschrift (Glyphen, Zeilen, Tabellen, Arbeitsblatt-Felder) |
| `src/storage.ts` | IndexedDB-Speicher + Prüfung von Sicherungen (Obergrenzen großzügig, Sicherungen bis 500 MB) |
| `src/theme.css` | Aktuelles Design (spätere Regeln überschreiben frühere; neue Regeln ans Ende) |
| `ios/App/App/LectureRecorder.swift` | Native Aufnahme + Spracherkennung (Apple SpeechAnalyzer/SFSpeech), Mikrofonwahl (Rückseite, Richtwirkung), VoiceLift, Ablage |
| `ios/App/App/*.lproj/InfoPlist.strings` | Berechtigungstexte Deutsch/Englisch |
| `ios/App/App/HandwriteNativePlugin.swift` | Apple-Texterkennung (Vision) für Fotos von Text und Tafelbildern |
| `ios/App/ShareExtension/` | „Teilen mit Handwritten“ aus der Fotos-App |
| `ios/App/HandwrittenWidgets/` | Home-Bildschirm-Widgets (ab iOS 17), alle im Papier-Stil (`PaperTile`: runder Knopf auf liniertem Papier, Name mit Serifen): **Lehrer-Knopf** (rot; pausiert eine laufende Aufnahme und öffnet eine wählbare App), **Aufnahme starten** (bewegte Tonspur, öffnet „Mitschreiben“), **Stelle markieren** (`MarkMomentIntent`, markiert im Hintergrund die aktuelle Stelle einer laufenden Aufnahme) und **Neues Blatt** (öffnet ein leeres Dokument). Im Kontrollzentrum (ab iOS 18): Lehrer-Knopf, Aufnahme pausieren, Stelle markieren, Neues Blatt (`NewNoteIntent`). Ein Widget „Fortsetzen“ gibt es bewusst nicht mehr; dazu der Lehrer-Knopf als Schalter im Kontrollzentrum (ab iOS 18; Aktion `TeacherButtonIntent.swift` steckt in App und Erweiterung, sonst darf das Kontrollzentrum die App nicht öffnen). Was der Lehrer-Knopf tut, wählt man in der App (Einstellungen → Lehrer-Knopf und im Tutorial, 10 Möglichkeiten, die Hälfte hinter „Mehr“; gespeichert in der App-Gruppe `group.de.vonhuelsen.handwritten` unter `hs-teacher-app`): „Keine App“ pausiert nur (`PauseRecordingIntent`, eine LiveActivityIntent, läuft im Hintergrund im App-Prozess, Handwritten erscheint nicht), sonst pausiert `TeacherButtonIntent` und öffnet die App per `OpenURLIntent` (ab iOS 18, ohne Umweg über Handwritten). Im Kontrollzentrum gibt es zwei Knöpfe („Lehrer-Knopf“, „Aufnahme pausieren“), weil ein Steuerelement nicht zwischen zwei Aktionen umschalten kann. Goodnotes hat keinen offiziellen Link: Es öffnet sich mit der Meldung „Nicht unterstützter Dateityp“, nach „OK“ ist man in Goodnotes (getestet, jeder `goodnotes://`-Pfad zeigt sie; vom Nutzer so akzeptiert). Ein Tipp öffnet `handwritestudio://lehrer?app=…`, `…://aufnahme` bzw. `…://neu`; die App verarbeitet das in `ios/App/App/WidgetLinks.swift`, „aufnahme“/„neu“ holt die Web-App über `takePendingAction` ab. |
| `src/mathText.ts` | Formeln aus KI-Antworten (LaTeX mit/ohne `$`, `\\( \\)`) und getippte Kürzel (`sqrt(16)`, `x^2`, `<=`, `3 * 4`) → echte Mathe-Zeichen (vom Inhaber so gewünscht). Läuft beim Einfügen in Textfelder (`pasteMath`, mit Meldung) und spätestens beim Schreiben (`generate`), auch bei „Lösen“ und KI-Analyse. Normaler Text, Preise, Dateinamen, Links und Code bleiben unverändert. Jedes Zeichen, das hier entsteht, braucht eine Form in `src/demo.ts` (`mathForms`, `SCRIPTS`, `OVER`; der Test prüft das). |
| `src/formula.ts` | Formelsatz wie von Hand auf Papier: Bruchstriche, Hochzahlen, Wurzeln, Grenzen unter lim/∑, große Klammern, Matrizen, Fälle, Ergebniskasten, beliebig tief verschachtelt (vom Inhaber so gewünscht; innen nie kleiner als `SMALLEST`). Im Text steht eine Formel als lesbare Zeile, die `mathText.ts` erzeugt: `600⁄(1+599e^(-0,6t))` (`⁄` U+2044 = Bruchstrich, `/` bleibt Schrägstrich), `√(…)`, `lim_(t→∞)`, `⟦1; 2⟧` Vektor/Matrix, `⟬…⟭` Determinante, `⦃…⦄` Fälle, `(n über k)`, `▭(…)` Kasten, `‾(A∪B)` Strich darüber, `⏟(…)_(…)` geschweifte Klammer darunter, `=^(!)` über einem Zeichen. `tests/robust.test.ts` schreibt 4.500 zufällige, auch kaputte Eingaben – nach Änderungen an Umwandlung oder Formelsatz muss er grün sein. Emojis schreibt die App nicht (✅ wird ✓, 👉 wird →, der Rest fällt weg; `withoutEmoji` in `engine.ts`). Hohe Formeln rücken in `engine.ts` um ganze Zeilen nach unten (`room`). |
| `src/natural.ts` | Natürliche Unregelmäßigkeit (vom Inhaber so gewünscht: „so realistisch handschriftlich wie möglich“): `vary` schreibt jeden Buchstaben etwas anders (nie zwei gleiche), `freeLine` zieht Striche ohne Lineal, `turnCorners` macht weiche Ecken. Eigene Zufallsfolge (`hand` in `engine.ts`), damit sich Zeilenumbrüche dadurch nicht ändern. |
| `src/goodnotes.ts` | Export als .goodnotes-Datei (Schrift als bearbeitbare Stiftstriche). Papier: liniert, kariert, gepunktet (`dotted`, Punkte im Karo-Raster, `dotsPath` in `src/model.ts`), blanko; die gepunktete Goodnotes-Vorlage in `src/goodnotesTemplates.ts` erzeugt `scripts/make-dotted-goodnotes.py` einmalig aus der leeren. |
| `site/` | Statische Website (index, datenschutz, impressum, nutzungsbedingungen, support, lizenzen) |
| `tests/` | Vitest-Tests |

## Übersetzung (Deutsch/Englisch)

- Texte stehen **auf Deutsch im Code** und werden mit `t('…')` (in `App.tsx`: `tr('…')`) übersetzt. Platzhalter: `t('{n} Dokumente', { n })`.
- Englisch steht in `src/i18n.en.ts`, Schlüssel = deutscher Originaltext. **Jeder neue sichtbare Text braucht einen Eintrag dort** (auch `aria-label`, `title`, `placeholder`, `confirm()`-Texte).
- Einzahl/Mehrzahl als zwei eigene Texte (`'1 Absatz'` / `'{n} Absätze'`).
- Datum/Zahlen mit `locale()` aus `i18n.ts`, nie fest `'de-DE'`.
- Nie angezeigte Texte vergleichen (z. B. `status.includes('fehl')`), sondern Zustände.
- Sprachwechsel: Einstellungen → Sprache, App lädt neu (`localStorage` `hs-lang`).
- Fehlermeldungen aus Swift sind deutsch; die Oberfläche übersetzt sie über `t(message)`. Neue Swift-Meldungen also auch in `i18n.en.ts` eintragen.

## Befehle

```bash
npm install
npm test                 # Vitest, muss grün bleiben
npx tsc --noEmit -p .    # Typprüfung
npm run dev              # Browser-Vorschau (ohne native Funktionen)
npm run build && npx cap sync ios   # Web-Teil bauen und ins iOS-Projekt kopieren
```

iOS (Xcode muss installiert sein, Projekt `ios/App/App.xcodeproj`, Scheme `App`):

```bash
# Simulator (UDID mit `xcrun simctl list devices` finden)
cd ios/App && xcodebuild -project App.xcodeproj -scheme App -configuration Debug \
  -destination 'id=<SIMULATOR-UDID>' -derivedDataPath build/DDsim build
xcrun simctl install <SIMULATOR-UDID> build/DDsim/Build/Products/Debug-iphonesimulator/App.app
xcrun simctl launch <SIMULATOR-UDID> de.vonhuelsen.handwritten

# Echtes iPad (ID mit `xcrun devicectl list devices` finden)
xcodebuild -project App.xcodeproj -scheme App -configuration Debug \
  -destination 'id=<IPAD-ID>' -derivedDataPath build/DD -allowProvisioningUpdates build
xcrun devicectl device install app --device <IPAD-ID> build/DD/Build/Products/Debug-iphoneos/App.app
```

Swift-Pakete: nur die Capacitor-Plugins über `CapApp-SPM`. Nach `npm install` eines Capacitor-Plugins immer `npx cap sync ios`.

## Android (Google Play)

- Projekt `android/` (Capacitor), Paket `de.vonhuelsen.handwritten`, Version in `android/variables.gradle` (`handwrittenVersionName`, `handwrittenVersionCode` bei jedem Upload erhöhen). Anleitung für den Inhaber: `appstore/GOOGLE-PLAY.md`.
- Bauen: `npm run android:bundle` (signiertes .aab, braucht `android/keystore.properties` + `android/upload-keystore.jks`, beide nie committen), `npm run android:debug` (Debug-APK, Testanzeigen). Java 21 und Android-SDK kommen aus Homebrew (`scripts/android-build.sh`).
- Android 1.0 ohne Mitschreiben, KI-Analyse, Text aus Foto, Widgets, Lehrer-Knopf, Teilen (vom Inhaber so entschieden). Weiche: `hasNative()` in `src/native.ts` ist nur auf iOS wahr (eigenes Swift-Plugin), `isApp()` in jeder App, `isAndroid()` in `src/device.ts`. Auf Android ersetzt `t()` „iPad“ durch „Tablet“/„Handy“ und „Apple Pencil“ durch „Stift“ (`forAndroid`).
- Eigenes Android-Plugin `HandwriteNativePlugin.java` kann nur `adContext` (Debug → Testanzeigen). Zurück-Taste: `src/androidBack.ts` + `MainActivity.java`. Android-Cloud-Sicherung ist aus (`allowBackup=false`).
- AdMob: eigene Android-App (App-ID in `android/variables.gradle`, Anzeigenblock `androidInterstitialId` in `src/nativeAds.ts`). App-Symbole/Store-Grafiken: `scripts/make-android-icons.py`.
- Testen: Emulator „Pixel Tablet“ im Querformat (`emulator -avd hs-tablet`).

## Website veröffentlichen

Jeder Push auf `main` startet `.github/workflows/pages.yml`: `npm ci`, `npm test`, dann wird der Ordner `site/` auf GitHub Pages veröffentlicht. **Schlagen die Tests fehl, wird die Website nicht aktualisiert.** Screenshots liegen in `site/img/` (1600 px breit, JPEG ~80 %). Website- und App-Store-Fotos (`appstore/screenshots-ipad-13`, `appstore/screenshots-iphone`) entstehen mit Beispieldaten aus der Web-Vorschau über `scripts/store-shots/` (Anleitung dort in `README.md`).

## Arbeitsweise

- Kleine, gezielte Änderungen; vorhandene Stile und Muster weiterverwenden.
- Nach Änderungen: `npx tsc --noEmit -p .` und `npm test`, Oberfläche im Simulator (Querformat) ansehen.
- Commits auf Deutsch, aussagekräftig. `.claude/launch.json` nie committen (lokale Pfade).
- Rechtstexte sind vollständig: Anbieter ist die **pvh debt capital advisory GmbH** (Frankfurt am Main), Kontakt `kontakt@handwritten-app.de`. Impressum, Datenschutz, Nutzungsbedingungen und Hilfe liegen in `site/` und sind in der App unter Einstellungen verlinkt (`SITE` in `src/SettingsSheet.tsx`). Inhaltliche Änderungen an diesen Texten nur nach Rücksprache.

## Wie der Projektinhaber arbeitet

- Kommuniziert auf **Deutsch**, oft per Spracheingabe (Tippfehler sind normal). Antworten auf Deutsch, klar und ohne Fachchinesisch.
- Nutzt ein **iPad Air (M1, 5. Generation) im Querformat** mit Apple Pencil. Zielgruppe: Schülerinnen und Schüler (Bedienung muss ein Siebtklässler verstehen).
- Erwartet gründliche, fertige Arbeit: selbst testen (Simulator, Screenshots), nicht nur Code ändern.
- **Committen und pushen nur nach ausdrücklicher Zustimmung.** Am Ende einer Aufgabe kurz zusammenfassen und fragen.
- Ändert sich die Oberfläche sichtbar, gehören **neue Website-Screenshots** dazu (`site/img/`).
- Mag ruhiges, professionelles Design (Vorbild: GoodNotes, Notes-Apps), keine überladenen Ansichten; Einstellungen lieber zum Ausklappen.

## Datenmodell (kurz)

- `Library` (`src/model.ts`), gespeichert in IndexedDB (`src/storage.ts`, Schlüssel `current` und `last-good`):
  - `notes: Note[]` – Dokument mit `text` (Eingabe), `renderedText` (geschrieben), `settings` (Schrift, Papier, Ränder, `profileId`), `edits` (verschobene/gelöschte Buchstaben), `annotations`, `drawings`, `fields` (Arbeitsblatt-Felder), `folderId`, `favorite`.
  - `folders: Folder[]` – `parentId` für Unterordner, `color`.
  - `profiles: Profile[]` – eine Handschrift: `glyphs` (Buchstabe → Varianten aus Strichen), `pairs` (Buchstabenverbindungen, Stufe 3/4), `rhythm` (veraltet, wird beim Laden entfernt), `words`, `unlocked` (Stufe 3/4 per Video).
  - `templates` – eigene Papiervorlagen/Arbeitsblätter als Bilder (Data-URLs).
  - `deleted` – Löschmarken (für Abgleich), `defaults` – Voreinstellungen für neue Dokumente.
- Sicherung = diese `Library` als `.handwrite.json`.
- Transkripte liegen nativ in `Documents/Lectures/<id>.json` + `<id>.m4a` (siehe `LectureStore` in Swift) **und** als Dokument in der Library: Note mit id `tr-<lectureId>` und Feld `lecture` (Text, Thema, KI-Analyse, ohne Ton; `upsertTranscript`/`dropTranscript`/`docLecture` in `src/lecture.ts`). So stehen sie in „Dokumente“, lassen sich in Ordner ziehen und sind in der Sicherung. Beim Start gleicht die App beide ab (leere Transkripte ohne Thema kommen nicht in „Dokumente“; fehlt die native Datei, schreibt `restore` sie zurück). Gelöscht wird nur über den Mülleimer (Transkript oder Dokument-Menü), dann beides. Tonaufnahmen werden beim Verlassen des Endbildschirms gelöscht, sonst nach 7 Tagen; der Text bleibt.
- Kleine Vorlieben in `localStorage` (`hs-lang`, `hs-tr-locale`, `hs-tr-room`, `hs-tr-live`, `hs-filter`, `hs-sort`, `hs-layout`, `hs-under16`, `hs-ad-free-until`, `hs-coins`, `hs-coin-stats`, `hs-coin-nudge`, `hs-solve`, `hs-solve-ok`, `hs-solve-history`, `hs-device`).

## Native Schnittstellen (Capacitor-Plugins)

- `LectureRecorder` (`ios/App/App/LectureRecorder.swift`, TS-Typen in `src/lecture.ts`):
  Live-Updates kommen mehrmals pro Sekunde, der ganze Text nur, wenn er sich geändert hat (`changed` in Swift, `useLiveLecture`/`useLiveRunning` mit einem gemeinsamen Abo in `src/LectureSheet.tsx`). Nicht wieder den vollen Text in jedes Update packen: Das ließ die App ruckeln. Live-Text (ab iPadOS 26): zwei Erkenner im selben `SpeechAnalyzer` – ein schneller (`fast`, `.fastResults`) nur für den Live-Text, der genaue liefert die gespeicherten Absätze; was der genaue fertig hat, ersetzt den schnellen Text.
  `availability`, `requestAccess`, `start({locale, room, subject, terms, live})`, `pause`, `resume`, `mark`, `stop`, `current`, `saved`, `transcribeAudio` (ganze Aufnahme neu erkennen, Apple; in der Oberfläche nicht mehr verwendet), `aiAvailability`, `downloadModel`, `cancelDownload`, `removeModel` (Event `aiModel`), `analyze({id, language, subject})`, `cancelAnalysis` (Event `analysis`), `setTopic({id, topic})` (Thema im gespeicherten Transkript), `remove({id, audioOnly})`. Live-Updates per Event.
- `restore({lesson})` schreibt ein Transkript aus der Library zurück nach `Documents/Lectures` (z. B. nach dem Laden einer Sicherung).
- `HandwriteNative` (`HandwriteNativePlugin.swift`, `src/native.ts`): `recognizeText`, `recognizeDocument` (Vision), `takeSharedImages` (Share-Extension).
- Community-Plugins: `@capacitor-community/admob`, `@capacitor/network`, `@capacitor/filesystem`, `@capacitor/share`.

## Wichtige Entscheidungen (und warum)

- **„Genau erkennen“ (Whisper large-v3 über WhisperKit) wurde entfernt:** Das große Modell brachte das iPad (M1) zum Absturz bzw. an die Speichergrenze. Die App löscht ein früher geladenes Modell beim Start (`Application Support/Whisper`). Nicht wieder einbauen, ohne es auf einem echten iPad mit langen Aufnahmen getestet zu haben. Parakeet (FluidAudio) wurde verworfen, weil es auf Deutsch keine Satzzeichen liefert.
- **Mikrofon im Klassenraum:** Das iPad liegt mit dem Bildschirm zum Schüler; aufgenommen wird über das rückseitige Mikrofon mit Richtwirkung nach vorne, ohne System-Sprachaufbereitung (`.measurement`), Pegel per `VoiceLift`.
- **Fachbegriffe** je Fach (`src/subjects.ts`) helfen der Erkennung, nur bei deutscher Aufnahmesprache. Das Fach steht beim Öffnen immer auf „Allgemein“.
- **Fremdsprachenunterricht (Englisch, Französisch, Spanisch):** Der Unterricht mischt Deutsch und die Fremdsprache. Live wird Deutsch erkannt (ohne die fremdsprachigen Fachbegriffe, die sonst deutsche Sätze „eindeutschen“). Nach dem Beenden wird die Aufnahme in beiden Sprachen erkannt und abschnittsweise die Sprache mit der höheren Erkennungssicherheit genommen (`mergeLanguages` in `LectureRecorder.swift`, nur mit SpeechAnalyzer ab iPadOS 26).
- **Tonaufnahme:** wird nie angezeigt und gelöscht, sobald man den Endbildschirm verlässt (Speichern, Exportieren, Übernehmen, Zurück); sonst spätestens nach 7 Tagen.
- **Arbeitsblätter:** Text steht auf der gedruckten Antwortlinie (Grundlinie unten im Feld), Tabellenzellen mittig.
- **Übersetzung mit deutschen Schlüsseln** statt IDs, damit der Code lesbar bleibt.

## Testen – praktische Tipps

- Geräte des Inhabers: iPad Air (M1), ID `00008103-000C14A22128A01E`. Simulator zum Testen: iPad Pro 13 (Querformat); fürs iPhone ein iPhone-17-Pro-Simulator.

- Browser: `npm run dev` (Vite, Adresse steht in der Ausgabe). Nicht verfügbar: Transkribieren, Werbung, Vision. `?offline` zeigt die Internet-Sperre, `?ads` simuliert Werbestellen (nur im Dev-Modus).
- Englisch testen: in der Browser-Konsole `localStorage.setItem('hs-lang','en'); location.reload()`. Fehlende Übersetzungen erscheinen im Dev-Modus als `[i18n] missing:` in der Konsole.
- Simulator: Screenshots mit `xcrun simctl io <UDID> screenshot datei.png` (kommen im Querformat). Logs: `xcrun simctl launch --console-pty <UDID> de.vonhuelsen.handwritten`; native Meldungen beginnen mit `[Transkribieren]`.
- Werbung im Simulator/Debug: Googles Test-Anzeigen („Test mode“), schließen über das X oben rechts.
- Codex in der Cloud (Linux) kann `npm test`, `tsc` und den Web-Build ausführen, aber **keine iOS-Builds** – dafür braucht es einen Mac mit Xcode.

## Bekannte Probleme / Ideen

- Die schnelle Apple-Erkennung nach einer Aufnahme ohne Live-Text lieferte im Simulator keinen Text – auf echtem iPad prüfen.
- Lange Zeilen in `App.tsx` erschweren Änderungen; bei größeren Umbauen gern in Komponenten aufteilen (Verhalten unverändert lassen, Tests grün halten).
- Die Website ist nur auf Deutsch.

## Offene Punkte

- AdMob-App nach Veröffentlichung mit dem App-Store-Eintrag verknüpfen und für Live-Anzeigen prüfen lassen; Testmodus für Version 1.0 erst zur öffentlichen Freigabe deaktivieren.
- Domain www.handwritten-app.de mit GitHub Pages verbinden, danach `SITE` in der App und die URLs in `appstore/APP-STORE.md` umstellen.
- Apple-Entwicklerkonto als Organisation (D-U-N-S) anlegen, Händlerstatus (EU) angeben.
- App-Store-Veröffentlichung (Texte und Screenshots in `appstore/`, Rechtsprüfung in `appstore/RECHTSPRUEFUNG.md`).
- Transkribieren im echten Klassenraum weiter testen (Mikrofon über die Rückseite).
- Internet-Sperre im Flugmodus auf dem echten iPad prüfen.
