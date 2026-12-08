# Handwritten – Google Play (Android)

Die Android-Version ist dieselbe App wie auf dem iPad (gleicher Web-Code), nur in einer Android-Hülle (`android/`).
Diese Anleitung sagt, **was du selbst tun musst**, und was schon fertig ist.

---

## Was auf Android geht – und was nicht

| Funktion | Android 1.0 |
|---|---|
| Text in eigener Handschrift, Handschrift einrichten (4 Stufen) | ✅ |
| Arbeitsblätter ausfüllen (Foto/PDF, Felder erkennen) | ✅ |
| Export (PDF, SVG, Notizbuch-Datei), Sicherung speichern/laden | ✅ (über das Android-Teilen-Menü) |
| Bibliothek, Ordner, Favoriten, geführte Tour | ✅ |
| Werbung (AdMob, stumm, ohne Auswahl), Einwilligung (DSGVO), Internet-Pflicht | ✅ |
| **Mitschreiben** (Aufnahme + Spracherkennung) | ❌ ausgeblendet – nur iPad (Apple-Spracherkennung) |
| **KI-Analyse** | ❌ ausgeblendet – hängt an Mitschreiben |
| **Text aus Foto** (Tafel/Heft abschreiben) | ❌ ausgeblendet – nutzt Apples Texterkennung |
| Widgets, Lehrer-Knopf, „Teilen mit Handwritten“ aus Fotos | ❌ gibt es auf Android nicht |

Mitschreiben und Text aus Foto ließen sich später nachbauen (Android-Spracherkennung bzw. Googles Texterkennung auf dem Gerät).
Das ist eine eigene, größere Aufgabe.

Texte in der App, die „iPad“ sagen, heißen auf Android automatisch „Tablet“ (auf Handys „Handy“), „Apple Pencil“ heißt „Stift“.
Die Zurück-Taste von Android schließt offene Fenster bzw. führt vom Dokument zur Bibliothek.

---

## Teil A – Was nur du machen kannst

### 1. Google-Play-Entwicklerkonto (einmalig 25 US-$)
https://play.google.com/console/signup

- **Als Organisation** anmelden (wie bei Apple): Anbieter ist die **pvh debt capital advisory GmbH**. Dafür braucht Google die **D-U-N-S-Nummer** der GmbH (dieselbe wie für Apple) und eine Website (https://huelsenfrucht-gif.github.io/handwrite-studio/ bzw. später www.handwritten-app.de).
- Google prüft Identität, Telefon und E-Mail (kontakt@handwritten-app.de). Das dauert ein paar Tage.
- **Warum Organisation?** Neue *private* Konten müssen jede neue App zuerst **14 Tage lang mit mindestens 12 Testern** in einem geschlossenen Test laufen lassen, bevor sie öffentlich erscheinen darf. Für Organisationskonten gilt diese Pflicht nicht.
  Falls du doch ein privates Konto nimmst: 12 Personen (Familie, Freunde, Mitschüler mit Android-Gerät) brauchst du dann mit ihrer Google-Mail-Adresse; sie müssen dem Test beitreten und die App 14 Tage am Stück installiert lassen.

### 2. App in der Play Console anlegen
Play Console → **App erstellen**

| Feld | Eintrag |
|---|---|
| App-Name | Handwritten |
| Standardsprache | Deutsch – de-DE |
| App oder Spiel | App |
| Kostenlos oder kostenpflichtig | Kostenlos (lässt sich später nicht mehr ändern – passt, die App bleibt kostenlos) |

Paketname (wird mit dem ersten Upload festgelegt, nie mehr änderbar): `de.vonhuelsen.handwritten`

### 3. Play App Signing
Beim ersten Upload fragt Google nach der App-Signatur: **„Von Google generierten Schlüssel verwenden“** (Standard) lassen.
Google signiert die App dann selbst; unser Bundle ist nur mit dem **Upload-Schlüssel** signiert (siehe Teil C).

### 4. Angaben unter „App-Inhalte“ (Play Console → Richtlinien → App-Inhalte)

**Datenschutzerklärung:** https://huelsenfrucht-gif.github.io/handwrite-studio/datenschutz.html
(Achtung: Die Datenschutzerklärung spricht bisher nur vom iPad/App Store. Vor dem Start um einen Satz zu Android/Google Play ergänzen – Rechtstexte ändere ich nur nach Rücksprache mit dir.)

**App-Zugriff:** „Alle Funktionen sind ohne besondere Zugriffsrechte verfügbar“ (keine Anmeldung).

**Werbung:** „Ja, meine App enthält Werbung.“

**Einstufung (IARC-Fragebogen):** Kategorie „Referenz, Nachrichten oder Bildung“ (bzw. „Alle anderen App-Typen“). Gewalt, Sexualität, Sprache, Drogen, Glücksspiel: überall **Nein**. Nutzer können **nicht** miteinander kommunizieren, keine Inhalte teilen, kein Standort wird geteilt, keine digitalen Käufe. Ergebnis: USK ab 0 / PEGI 3.

**Zielgruppe und Inhalte** – wichtige Entscheidung:
- Wählst du Altersgruppen **unter 13**, gilt Googles **Familienrichtlinie**: Dann müssen alle Anzeigen als „an Kinder gerichtet“ angefordert werden und die Werbe-ID darf nicht genutzt werden (bringt deutlich weniger Werbeeinnahmen und braucht eine kleine Code-Änderung, die ich dann einbaue).
- Empfehlung: **13–15, 16–17, 18 und älter** wählen (Schülerinnen und Schüler ab Klasse 7/8, Studierende, Erwachsene). Bei „Spricht die App Kinder an?“ ehrlich antworten; die Gestaltung ist neutral (keine Comicfiguren).
- Unter 16 gibt es in der App ohnehin nur nicht-personalisierte Werbung (Schalter in den Einstellungen).

**Datensicherheit** (was die App bzw. das Werbe-SDK erhebt):
| Frage | Antwort |
|---|---|
| Erhebt oder teilt die App Nutzerdaten? | Ja (nur durch Google AdMob für Werbung) |
| Werden alle Daten bei der Übertragung verschlüsselt? | Ja |
| Können Nutzer das Löschen ihrer Daten anfordern? | Nein bzw. „keine Kontodaten“ – es gibt kein Konto; Dokumente liegen nur auf dem Gerät |
| **Gerät oder andere IDs** (Werbe-ID) | erhoben **und** geteilt · Zweck: Werbung, Analyse, Betrugsprävention · nicht optional |
| **Ungefährer Standort** (aus der IP-Adresse, durch AdMob) | erhoben und geteilt · Werbung |
| **App-Aktivitäten → App-Interaktionen** (Anzeigen gesehen/angetippt) | erhoben und geteilt · Werbung, Analyse |
| **App-Infos und -Leistung → Absturzprotokolle, Diagnosedaten** (AdMob) | erhoben · Analyse |
| Texte, Handschriften, Fotos, Dateien | **nicht** erheben (bleiben auf dem Gerät, keine Cloud-Sicherung durch Android) |

**Werbe-ID:** „Ja, die App nutzt die Werbe-ID“ · Zweck: Werbung oder Marketing.

**Behördliche App / Finanzfunktionen / Gesundheit / Nachrichten:** jeweils Nein.

### 5. Store-Eintrag (Play Console → Wachstum → Store-Präsenz → Haupt-Store-Eintrag)

**App-Name** (30 Z.): `Handwritten`

**Kurzbeschreibung** (80 Z.):
```
Getippter Text in deiner eigenen Handschrift – für Notizen und Arbeitsblätter.
```

**Vollständige Beschreibung** (4000 Z.):
```
Handwritten verwandelt getippten Text in deine echte Handschrift – Buchstabe für Buchstabe aus deinem eigenen Alphabet.

SO EINFACH GEHT’S
1. Schreib a–z und A–Z einmal mit dem Stift auf dem Tablet.
2. Tippe oder füge deinen Text ein.
3. Tippe auf „In Handschrift verwandeln“ – fertig.

ARBEITSBLÄTTER AUSFÜLLEN
Lade ein Arbeitsblatt als Foto oder PDF – auch mehrere Seiten auf einmal. Die App erkennt Lücken, Antwortlinien und Tabellenzellen und schreibt deine Antworten in deiner Handschrift genau an die richtige Stelle.

SIEHT AUS WIE VON HAND
• Natürliche Schwankungen, versetzte Zeilenanfänge
• Tabellen mit handgezogenen Linien
• Überschriften mit Textmarker markieren – Farbe frei wählbar
• Liniert, kariert, gepunktet, blanko oder dein eigenes Papier

EXPORT FÜR DEINE NOTIZ-APP
Exportiere als PDF für jede Notiz-App und zum Drucken, als SVG – oder als Notizbuch-Datei, in der die Schrift als bearbeitbare Stiftstriche erhalten bleibt.

DEINE DATEN BLEIBEN BEI DIR
Keine Anmeldung, kein Konto, keine Cloud. Texte und Handschriften werden nur auf deinem Gerät gespeichert. Eine Sicherung speicherst du selbst als Datei.

KOSTENLOS
Handwritten ist kostenlos und finanziert sich durch Werbung. Deshalb braucht die App eine Internetverbindung. Werbung erscheint nur vor dem Schreiben, nie mittendrin – und immer ohne Ton.

Am besten auf einem Tablet mit Stift.
```
(Im iOS-Text steht „Text aus Fotos“ und „Unterricht mitschreiben“ – auf Android bewusst weggelassen, weil es diese Funktionen dort noch nicht gibt. Keine fremden Markennamen im Text.)

**Grafiken** (liegen fertig in `appstore/android/`):
- App-Symbol 512 × 512: `appstore/android/icon-512.png`
- Vorstellungsgrafik 1024 × 500: `appstore/android/feature-graphic.png`
- Screenshots Tablet (10 Zoll, Querformat): `appstore/android/screenshots-tablet/`
  Google verlangt mindestens 2 Screenshots. Für **Telefon** kannst du zusätzlich die iPhone-Screenshots nehmen, besser aber später echte Android-Handy-Screenshots.

**Kategorie:** Bildung · **Tags:** Bildung, Produktivität, Notizen
**Kontaktdaten:** E-Mail kontakt@handwritten-app.de, Website https://huelsenfrucht-gif.github.io/handwrite-studio/

### 6. Länder und Freigabe
- **Produktion → Länder/Regionen:** Deutschland, Österreich, Schweiz (oder alle).
- Organisationskonto: Bundle unter **Produktion → Neuen Release erstellen** hochladen → „Zur Überprüfung senden“. Google prüft meist 1–7 Tage.
- Privates Konto: erst **Test → Geschlossener Test** (12 Tester, 14 Tage), danach „Produktionszugriff beantragen“.

### 7. Nach der Veröffentlichung: AdMob verknüpfen
AdMob → Apps → Handwritten (Android) → App-Einstellungen → **App-Store-Details hinzufügen** → Google Play, nach „de.vonhuelsen.handwritten“ suchen.
Erst danach prüft AdMob die App und liefert volle Werbung aus.
Eigene Android-Geräte in AdMob unter **Einstellungen → Testgeräte** eintragen und nie auf echte Anzeigen tippen.

### 8. Upload-Schlüssel sichern (sehr wichtig)
Die Dateien `android/upload-keystore.jks` und `android/keystore.properties` (mit dem Passwort) liegen nur auf diesem Mac und sind bewusst **nicht** in Git.
Kopiere beide an einen sicheren Ort (z. B. Passwort-Manager oder verschlüsselter USB-Stick). Geht der Upload-Schlüssel verloren, kann Google ihn zwar zurücksetzen, das dauert aber einige Tage.

---

## Teil B – Was schon erledigt ist

- Android-Projekt (`android/`, Capacitor 8, Ziel Android 16 / API 36, ab Android 7 / API 24), Paket `de.vonhuelsen.handwritten`, Version **1.0.7** (Versionscode 1).
- AdMob: eigene Android-App „Handwritten“ mit Vollbild-Anzeigenblock angelegt; App-ID in `android/variables.gradle`, Anzeigenblock in `src/nativeAds.ts`. Debug-Builds zeigen Googles Testanzeigen, das Release-Bundle echte Werbung. Die EU-Einwilligungsmitteilung in AdMob gilt auch für die Android-App (mit Link zur Datenschutzerklärung).
- Werbung stumm, ohne Auswahl, vor denselben Aktionen wie auf dem iPad; Einwilligung (DSGVO), „unter 16“ nur ohne Personalisierung; Internet-Sperre ohne Verbindung.
- Android-Cloud-Sicherung der App-Daten ist ausgeschaltet (Inhalte bleiben auf dem Gerät, wie versprochen).
- App-Symbol, Startbildschirm (Papier), Store-Grafiken: `scripts/make-android-icons.py`.
- Signiertes App-Bundle: `android/app/build/outputs/bundle/release/app-release.aab`.

---

## Teil C – Neues Bundle bauen (für jede neue Version)

Voraussetzung (einmal auf dem Mac, ist schon eingerichtet): Java 21 und Android-SDK über Homebrew.

1. In `android/variables.gradle` `handwrittenVersionCode` um 1 erhöhen (jeder Upload braucht eine höhere Zahl) und `handwrittenVersionName` anpassen.
2. Im Projektordner:
```bash
npm run android:bundle
```
3. Das fertige Bundle liegt in `android/app/build/outputs/bundle/release/app-release.aab` → in der Play Console hochladen.

Ohne `android/keystore.properties` entsteht ein unsigniertes Bundle, das Google ablehnt.
