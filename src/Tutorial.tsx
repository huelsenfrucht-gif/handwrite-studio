import { Mascot } from './Mascot';
import { useCoins } from './coins';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Camera, ChevronUp, MoreHorizontal, Pause, Presentation, Star, ArchiveRestore, ArrowLeft, ArrowRight, Check, CloudUpload, Download, FileText, HardDriveDownload, Mic, PenLine, Plus, Sparkles, X } from 'lucide-react';
import { demoGlyphs } from './demo';
import { guideY } from './Guide';
import { t } from './i18n';
import { hasNative, TEACHER_APPS, TEACHER_APPS_SHOWN, teacherApp } from './native';
import { forDevice, isAndroid, isPhone } from './device';

const DONE_KEY = 'hs-tutorial-done';
const store = (k: string, v?: string) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { /* private mode */ } return null; };
/** Shown once on the first start; later from Einstellungen → „So funktioniert’s“. */
export const tutorialSeen = () => store(DONE_KEY) === '1';
export const markTutorialSeen = () => { store(DONE_KEY, '1'); };
/** The guided tour, by version: raise TOUR_VERSION when the tour gets new steps, then everyone sees it once after the update. */
const TOUR_KEY = 'hs-tour-version', TOUR_VERSION = '3';
export const tourSeen = () => store(TOUR_KEY) === TOUR_VERSION;
export const markTourSeen = () => { store(TOUR_KEY, TOUR_VERSION); };

/** Handwriting sample drawn with the built-in letters (always the same, so it looks calm). */
function Hand({ text, width, zone = 22 }: { text: string; width: number; zone?: number }) {
  const parts: string[] = [];
  let pos = 0;
  for (const c of Array.from(text)) {
    const g = demoGlyphs[c]?.[0];
    if (!g) { pos += 26; continue; }
    const at = pos, sx = zone / 40;
    for (const s of g.strokes) parts.push(s.map((p, i) => `${i ? 'L' : 'M'}${((at + p.x) * sx).toFixed(1)} ${guideY(p.y, 4, zone).toFixed(1)}`).join(' '));
    pos += Math.max(14, g.advance - 10);
  }
  const w = pos * zone / 40;
  return <svg className="tu-hand" viewBox={`0 0 ${Math.max(w, 1)} ${zone * 3 + 8}`} width={Math.min(width, w * 1.4)} aria-hidden="true">
    <g fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">{parts.map((d, i) => <path key={i} d={d} />)}</g>
  </svg>;
}

/** Choice of what the teacher button does (also in the settings): pause only, or switch to an app. */
export function TeacherAppPicker({ compact }: { compact?: boolean }) {
  const [app, setApp] = useState('goodnotes');
  const [more, setMore] = useState(false);
  useEffect(() => { void teacherApp().then(a => { setApp(a); if (TEACHER_APPS.findIndex(x => x.id === a) >= TEACHER_APPS_SHOWN) setMore(true); }); }, []);
  const list = more ? TEACHER_APPS : TEACHER_APPS.slice(0, TEACHER_APPS_SHOWN);
  return <div className={`tu-apps ${compact ? 'compact' : ''}`} role="radiogroup" aria-label={t('Lehrer-Knopf öffnet')}>
    {list.map(a => <button key={a.id} role="radio" aria-checked={app === a.id} className={`${app === a.id ? 'on' : ''} ${a.id === 'none' ? 'stay' : ''}`}
      onClick={() => { setApp(a.id); void teacherApp(a.id); }}>{app === a.id ? <Check size={15} /> : a.id === 'none' ? <Pause size={14} /> : null}<span>{t(a.label)}</span></button>)}
    <button className="more" aria-expanded={more} onClick={() => setMore(!more)}>{more ? <ChevronUp size={16} /> : <MoreHorizontal size={16} />}<span>{more ? t('Weniger') : t('Mehr')}</span></button>
    {app === 'none' && <p className="tu-apps-note">{t(compact ? 'Pausiert nur. Du bleibst in deiner App.' : 'Die Aufnahme wird nur pausiert. Du bleibst in der App, in der du gerade bist. Im Kontrollzentrum nimmst du dafür „Aufnahme pausieren“.')}</p>}
  </div>;
}

type Slide = { key: string; eyebrow: string; title: string; text: string; points?: string[]; visual: ReactNode; extra?: ReactNode };

/** `required`: the first start. Every page has to be seen once, so there is no skipping.
 *  `welcome`: only the greeting before the guided tour, its button starts the tour; 'update': the same after an update (can be skipped, `onSkip`). */
export function Tutorial({ onClose, onSkip, required, only, welcome }: { onClose: () => void; onSkip?: () => void; required?: boolean; only?: string[]; welcome?: boolean | 'update' }) {
  const native = hasNative();
  const coinsOn = useCoins().enabled;
  const slides: Slide[] = welcome === 'update' ? [
    { key: 'welcome', eyebrow: t('Neu in Handwritten'), title: t('Schau dir an, was neu ist'), text: forDevice(coinsOn ? t('Handwritten ist jetzt übersichtlicher: Alles Wichtige steht unten in einer Leiste, neue Blätter legst du mit dem Plus in der Mitte an, und Transkripte haben einen eigenen Platz. Mit Münzen schaust du Werbung vorab und hast in der Schule Ruhe. Ein kurzer Rundgang zeigt dir alles direkt an den echten Knöpfen.') : t('Handwritten ist jetzt übersichtlicher: Alles Wichtige steht unten in einer Leiste, neue Blätter legst du mit dem Plus in der Mitte an, und Transkripte haben einen eigenen Platz. Ein kurzer Rundgang zeigt dir alles direkt an den echten Knöpfen.')),
      points: [t('Dauert nur ein paar Minuten'), t('Deine Dokumente und Handschriften bleiben, wie sie sind')],
      visual: <div className="tu-paper"><Hand text="Neu!" width={300} zone={30} /><span className="tu-paper-line" /><span className="tu-paper-line" /></div> },
  ] : welcome ? [
    { key: 'welcome', eyebrow: t('Willkommen'), title: t('Schön, dass du da bist'), text: isAndroid() ? t('Handwritten schreibt deinen getippten Text in deiner eigenen Handschrift. Ein kurzer Rundgang zeigt dir alles direkt an den echten Knöpfen.') : forDevice(t('Handwritten schreibt deinen getippten Text in deiner eigenen Handschrift und schreibt im Unterricht für dich mit. Ein kurzer Rundgang zeigt dir alles direkt an den echten Knöpfen.')),
      points: [t('Dauert nur ein paar Minuten'), isPhone() ? t('Alles bleibt auf deinem iPhone') : t('Danach richtest du deine Handschrift ein')],
      visual: <div className="tu-paper"><Hand text="Hallo!" width={320} zone={30} /><span className="tu-paper-line" /><span className="tu-paper-line" /></div> },
  ] : [
    { key: 'hello', eyebrow: t('Willkommen'), title: t('Getippt. In deiner Handschrift.'), text: forDevice(t('Handwritten schreibt deinen Text in deiner eigenen Handschrift. Alles bleibt auf deinem iPad.')),
      visual: <div className="tu-paper"><Hand text="Hallo!" width={320} zone={30} /><span className="tu-paper-line" /><span className="tu-paper-line" /></div> },
    { key: 'hand', eyebrow: t('Schritt 1'), title: t('Deine Handschrift einrichten'), text: t('Unter „Meine Handschrift“ schreibst du jeden Buchstaben einmal. Danach kennt die App deine Schrift. Drei weitere Stufen sind freiwillig.'),
      points: [t('Erst a–z und A–Z, dann Zahlen'), t('Später Buchstabenverbindungen für einen echten Schreibfluss')],
      visual: <div className="tu-steps">{[1, 2, 3, 4].map(n => <span key={n} className={n <= 2 ? 'on' : ''} style={{ animationDelay: `${n * 90}ms` }}>{n}</span>)}</div> },
    { key: 'write', eyebrow: t('Schritt 2'), title: t('Schreiben und ausfüllen'), text: isAndroid() ? t('Text eintippen oder aus einer PDF übernehmen, dann „In Handschrift verwandeln“. Arbeitsblätter füllst du direkt aus.') : t('Text eintippen oder aus PDF und Foto übernehmen, dann „In Handschrift verwandeln“. Arbeitsblätter füllst du direkt aus.'),
      visual: <div className="tu-flow"><div className="tu-card typed"><FileText size={18} /><span>Die Zelle ist …</span></div><ArrowRight size={22} className="tu-arrow" /><div className="tu-card written"><Hand text="Die Zelle" width={150} zone={16} /></div></div> },
    { key: 'record', eyebrow: t('Schritt 3'), title: t('Unterricht mitschreiben'), text: t('„Mitschreiben“ nimmt den Unterricht auf und macht daraus Text. Fach wählen, los.'),
      points: [t('Englisch- oder Französischunterricht? Fach wählen, dann werden beide Sprachen erkannt.'), t('Die Tonaufnahme wird automatisch gelöscht, der Text bleibt.')],
      visual: <div className="tu-wave">{Array.from({ length: 22 }, (_, i) => <i key={i} style={{ animationDelay: `${i * 60}ms`, height: `${18 + Math.abs(Math.sin(i * 1.7)) * 46}px` }} />)}<span className="tu-rec"><Mic size={20} /></span></div> },
    { key: 'save', eyebrow: t('Wichtig'), title: t('Speichern und Laden'), text: forDevice(t('Alles wird automatisch auf deinem iPad gespeichert. Aber: Löschst du die App oder bekommst ein neues iPad, ist ohne Sicherung alles weg.')),
      points: [isAndroid() ? t('Sicherung speichern: Einstellungen → „Sicherung speichern“, Datei an einem sicheren Ort ablegen.') : t('Sicherung speichern: Einstellungen → „Sicherung speichern“, Datei in iCloud Drive ablegen.'), forDevice(t('Sicherung laden: Auf dem neuen iPad Einstellungen → „Sicherung laden“ und die Datei wählen.')), t('Einzelne Dokumente teilst du über „Exportieren“ als PDF oder Notizbuch-Datei.')],
      visual: <div className="tu-save"><div className="tu-file"><HardDriveDownload size={26} /><strong>Handwritten.handwrite.json</strong><small>{t('Dokumente, Ordner, Handschriften')}</small></div><div className="tu-save-row"><span><CloudUpload size={18} />{t('Speichern')}</span><span><ArchiveRestore size={18} />{t('Laden')}</span><span><Download size={18} />{t('Exportieren')}</span></div></div> },
    ...(native ? [{ key: 'widgets', eyebrow: t('Schneller'), title: t('Widgets und Lehrer-Knopf'), text: t('Widget: Home-Bildschirm gedrückt halten → „Bearbeiten“ → „Widget hinzufügen“. Kontrollzentrum: herunterwischen → ＋ → „Steuerelement hinzufügen“.'),
      points: [t('Mit dem Stern (Widget oder Kontrollzentrum) markierst du eine wichtige Stelle, ohne die App zu wechseln.'), t('Der Lehrer-Knopf pausiert die Aufnahme und öffnet deine Notiz-App. Wähle sie hier:')],
      extra: <TeacherAppPicker />,
      visual: <div className="tu-widgets">
        <span className="tu-w paper"><b className="tu-w-badge red"><Presentation size={24} /><i className="tu-w-alert">!</i></b><b className="tu-w-name">{t('Lehrer-Knopf')}</b></span>
        <span className="tu-w paper"><b className="tu-w-badge ink"><span className="tu-w-wave">{[.4, .65, .9, 1, .9, .65, .4].map((h, i) => <i key={i} style={{ height: `${h * 24}px`, animationDelay: `${i * 90}ms` }} />)}</span><i className="tu-w-live" /></b><b className="tu-w-name">{t('Mitschreiben')}</b></span>
        <span className="tu-w paper"><b className="tu-w-badge yellow"><Star size={22} fill="currentColor" /></b><b className="tu-w-name marker">{t('Markieren')}</b></span>
        <span className="tu-w paper"><b className="tu-w-badge ink"><Plus size={22} /></b><b className="tu-w-name">{t('Neues Blatt')}</b></span>
      </div> } as Slide] : []),
    ...(native ? [{ key: 'share', eyebrow: t('Aus anderen Apps'), title: t('Fotos direkt teilen'), text: t('In der Fotos-App ein Foto von einem Text oder Tafelbild öffnen, auf „Teilen“ tippen und „Handwritten“ wählen. Die App übernimmt den Text in ein neues Dokument.'),
      visual: <div className="tu-flow"><div className="tu-card typed"><Camera size={18} /><span>{t('Foto')}</span></div><ArrowRight size={22} className="tu-arrow" /><div className="tu-card written"><Hand text="Die Zelle" width={150} zone={16} /></div></div> } as Slide] : []),
    { key: 'go', eyebrow: t('Fertig'), title: t('Los geht’s'), text: t('Du findest diese Einführung jederzeit wieder unter Einstellungen → „So funktioniert’s“.'),
      visual: <div className="tu-paper"><Sparkles size={26} className="tu-spark" /><Hand text="Viel Spaß!" width={340} zone={28} /><span className="tu-paper-line" /></div> },
  ];
  if (only && !welcome) for (let k = slides.length - 1; k >= 0; k--) if (!only.includes(slides[k].key)) slides.splice(k, 1);
  // Android has no „Mitschreiben“ (iOS only).
  if (isAndroid()) for (let k = slides.length - 1; k >= 0; k--) if (slides[k].key === 'record') slides.splice(k, 1);
  const [i, setI] = useState(0), [dir, setDir] = useState(1), [leaving, setLeaving] = useState(false);
  const last = i === slides.length - 1;
  const [seen, setSeen] = useState(0);
  const go = (n: number) => { if (n < 0 || n >= slides.length) return; if (required && n > seen + 1) return; setSeen(v => Math.max(v, n)); setDir(n > i ? 1 : -1); setI(n); };
  const close = () => { if (!welcome) markTutorialSeen(); setLeaving(true); setTimeout(onClose, 260); };
  const skip = () => { if (!onSkip) { close(); return; } setLeaving(true); setTimeout(onSkip, 260); };
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'ArrowRight') go(i + 1); else if (e.key === 'ArrowLeft') go(i - 1); else if (e.key === 'Escape' && !required) skip(); };
    window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key);
  });
  // Swipe between pages with a finger or the pencil.
  const start = useRef<number | null>(null);
  const s = slides[i];
  return <div className={`tu-backdrop ${leaving ? 'leaving' : ''}`} role="dialog" aria-modal="true" aria-label={t('Einführung')}
    onPointerDown={e => { if (!(e.target as HTMLElement).closest('button')) start.current = e.clientX; }}
    onPointerUp={e => { if (start.current === null) return; const dx = e.clientX - start.current; start.current = null; if (dx < -60) go(i + 1); else if (dx > 60) go(i - 1); }}>
    <section className="tu-sheet">
      {!required && <button className="tu-skip" onClick={skip} aria-label={t('Einführung schließen')}>{last ? <X size={20} /> : t('Überspringen')}</button>}
      <div className="tu-visual"><div key={s.key} className={`tu-stage ${dir > 0 ? 'from-right' : 'from-left'}`}>{s.key === 'welcome' ? <div className="tu-mascot"><Mascot mood="cheer" size={170} /></div> : s.visual}</div></div>
      <div className="tu-copy">
        <div key={s.key} className={`tu-text ${dir > 0 ? 'from-right' : 'from-left'}`}>
          <span className="tu-eyebrow">{s.eyebrow}</span>
          <h2>{s.title}</h2>
          <p>{s.text}</p>
          {s.points && <ul>{s.points.map((p, n) => <li key={n}><PenLine size={15} />{p}</li>)}</ul>}
          {s.extra}
        </div>
        <footer className="tu-nav">
          {slides.length > 1 ? <div className="tu-dots" role="tablist">{slides.map((x, n) => <button key={x.key} role="tab" aria-selected={n === i} aria-label={t('Seite {n}', { n: n + 1 })} className={n === i ? 'on' : ''} onClick={() => go(n)} disabled={required && n > seen + 1} />)}</div> : <span />}
          <div className="tu-buttons">
            {i > 0 && <button className="tu-back" onClick={() => go(i - 1)} aria-label={t('Zurück')}><ArrowLeft size={20} /></button>}
            <button className="tu-next" onClick={() => last ? close() : go(i + 1)}>{welcome ? t('Rundgang starten') : last ? t('Los geht’s') : t('Weiter')}{(!last || welcome) && <ArrowRight size={18} />}</button>
          </div>
        </footer>
      </div>
    </section>
  </div>;
}
