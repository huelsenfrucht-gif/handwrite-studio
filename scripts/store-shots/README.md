# App-Store- und Website-Fotos

Die Bilder entstehen aus der Web-Vorschau (`npm run dev`, Port 5173) in einem unsichtbaren Chrome, mit Beispieldaten.

```bash
cd scripts/store-shots
npm i --no-save puppeteer-core@23        # nutzt das installierte Google Chrome
node ws.mjs                              # Beispiel-Arbeitsblatt als Bild
node run.mjs - ipad a-seed.mjs && node run.mjs - ipad a-ws.mjs     # Beispieldaten (iPad)
node run.mjs - phone a-seed.mjs && node run.mjs - phone a-ws.mjs   # Beispieldaten (iPhone)
mkdir -p raw rawp
# iPad: library und coins zuerst (die Tour legt ein leeres Dokument an)
for s in library coins studio tables export worksheet levels widgets; do SCENE=$s node run.mjs raw/$s.png ipad scene.mjs; done
for n in 11 14; do HIDE=1 SCENE=tour$n node run.mjs raw/tour$n.png ipad scene.mjs; done
for s in library coins studio studiotext worksheetp export; do SCENE=$s node run.mjs rawp/$s.png phone scene.mjs; done
HIDE=1 SCENE=tour11 node run.mjs rawp/tour11.png phone scene.mjs
node compose.mjs ../../appstore/screenshots-ipad-13      # 10 Tafeln 2064 × 2752
node compose-phone.mjs ../../appstore/screenshots-iphone # 7 Tafeln 1206 × 2622
```

Website-Fotos (`site/img/`, 1600 × 1200, JPEG 80 %): `library`, `studio`, `tables`, `tour11` → `transcript`, `worksheet` aus `raw/` verkleinern.

Rundgang-Video (iPad quer, ca. 3 Minuten, ohne Statusleiste): nach den Beispieldaten
```bash
node video.mjs /tmp/rundgang.webm
ffmpeg -i /tmp/rundgang.webm -c:v libx264 -crf 18 -pix_fmt yuv420p -r 30 ~/Desktop/Handwritten-Rundgang.mp4
```
