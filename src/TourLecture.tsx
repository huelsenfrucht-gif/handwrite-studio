import { useState } from 'react';
import { Review } from './LectureSheet';
import type { Lecture } from './lecture';
import { getLang } from './i18n';

/**
 * The guided tour shows a finished transcript with an example „KI-Analyse“ on the real screen.
 * Nothing here is saved, sent to the native side or deleted: every action is a no-op.
 */
const DE = {
  topic: 'Fotosynthese',
  passages: [
    'So, setzt euch bitte. Heute geht es um die Fotosynthese, also darum, wie Pflanzen aus Licht ihre Nahrung herstellen.',
    'Pflanzen nehmen Wasser über die Wurzeln auf und Kohlenstoffdioxid über kleine Öffnungen in den Blättern, die Spaltöffnungen. In den Chloroplasten steckt der grüne Farbstoff Chlorophyll, der das Licht einfängt.',
    'Ganz wichtig, das schreibt ihr euch bitte auf: Aus Wasser und Kohlenstoffdioxid entstehen mit Lichtenergie Traubenzucker und Sauerstoff.',
    'Den Traubenzucker nutzt die Pflanze als Energie und als Baustoff. Den Sauerstoff gibt sie an die Luft ab, und den atmen wir.',
    'Zur Hausaufgabe: Seite 84, Aufgabe 2 und 3 bis Donnerstag. Und nächste Woche schreiben wir einen kurzen Test über Fotosynthese und Zellatmung.',
  ],
  analysis: `## Zusammenfassung
Die Stunde erklärte die Fotosynthese: wie Pflanzen mit Licht aus Wasser und Kohlenstoffdioxid Traubenzucker und Sauerstoff herstellen. Dazu kam, wo das in der Pflanze passiert und wofür Pflanze und Mensch die Produkte brauchen.

## Die Stunde im Detail
### Was die Pflanze aufnimmt
- Wasser kommt über die Wurzeln in die Pflanze.
- Kohlenstoffdioxid gelangt durch die Spaltöffnungen in die Blätter.
### Wo die Fotosynthese stattfindet
- In den Chloroplasten der Blattzellen.
- Das grüne Chlorophyll fängt das Licht ein und liefert die Energie.
### Was dabei entsteht
- Wasser + Kohlenstoffdioxid → (Licht) → Traubenzucker + Sauerstoff
- Traubenzucker dient der Pflanze als Energie und Baustoff, Sauerstoff geht an die Luft.

## Fachbegriffe
- Chlorophyll: grüner Farbstoff, der Licht aufnimmt
- Chloroplasten: Zellbestandteile, in denen die Fotosynthese abläuft
- Spaltöffnungen: kleine Öffnungen im Blatt für den Gasaustausch

## Aufgaben und Termine
- Hausaufgabe: Seite 84, Aufgabe 2 und 3, bis Donnerstag
- Nächste Woche: kurzer Test über Fotosynthese und Zellatmung

## Vorbereitung auf die nächste Stunde
### Wiederholen
- Die Gleichung der Fotosynthese auswendig können
- Aufgabe von Chlorophyll und Chloroplasten erklären
### Teste dich selbst
- Woher bekommt die Pflanze das Kohlenstoffdioxid?
- Warum brauchen auch Menschen die Fotosynthese?
### Nicht vergessen
- Hausaufgabe bis Donnerstag, Test nächste Woche`,
};

const EN: typeof DE = {
  topic: 'Photosynthesis',
  passages: [
    'Right, please sit down. Today is about photosynthesis, so how plants make their food from light.',
    'Plants take in water through their roots and carbon dioxide through tiny openings in their leaves, the stomata. The chloroplasts contain the green pigment chlorophyll, which captures the light.',
    'This is very important, please write it down: with light energy, water and carbon dioxide become glucose and oxygen.',
    'The plant uses the glucose for energy and as building material. It releases the oxygen into the air, and we breathe it.',
    'Homework: page 84, tasks 2 and 3 by Thursday. And next week we will write a short test on photosynthesis and cellular respiration.',
  ],
  analysis: `## Summary
The lesson explained photosynthesis: how plants use light to turn water and carbon dioxide into glucose and oxygen. It also covered where this happens in the plant and what plants and people need the products for.

## The lesson in detail
### What the plant takes in
- Water enters the plant through the roots.
- Carbon dioxide enters the leaves through the stomata.
### Where photosynthesis happens
- In the chloroplasts of the leaf cells.
- Green chlorophyll captures the light and provides the energy.
### What it produces
- Water + carbon dioxide → (light) → glucose + oxygen
- The plant uses glucose for energy and building material, oxygen goes into the air.

## Terms
- Chlorophyll: green pigment that absorbs light
- Chloroplasts: cell parts where photosynthesis takes place
- Stomata: tiny openings in the leaf for gas exchange

## Homework and dates
- Homework: page 84, tasks 2 and 3, by Thursday
- Next week: short test on photosynthesis and cellular respiration

## Preparing for the next lesson
### Revise
- Know the equation of photosynthesis by heart
- Explain what chlorophyll and chloroplasts do
### Test yourself
- Where does the plant get its carbon dioxide from?
- Why do people need photosynthesis too?
### Don't forget
- Homework by Thursday, test next week`,
};

function demoLecture(): Lecture {
  const d = getLang() === 'en' ? EN : DE;
  const start = new Date(); start.setHours(8, 0, 0, 0);
  // The lesson runs 45 minutes; the passages are spread over it, the „important“ one is marked.
  const at = [10, 420, 1260, 1680, 2580];
  return {
    state: 'stopped', id: 'tour-demo', startedAt: start.getTime(), duration: 2700, topic: d.topic,
    passages: d.passages.map((text, i) => ({ start: at[i], end: at[i] + 40, text })), markers: [1270],
    hasAudio: false, analysis: d.analysis, analysisTopic: d.topic,
  };
}

export function TourLecture({ onBack }: { onBack: () => void }) {
  const [lecture, setLecture] = useState(demoLecture);
  const none = () => undefined;
  return <Review lecture={lecture} busy="" error={null} native={false} onTopicChange={topic => setLecture(l => ({ ...l, topic }))}
    onBack={onBack} onExport={none} onUse={none} onDiscard={none} onAnalyze={async () => ''} onAnalysisDone={none} />;
}
