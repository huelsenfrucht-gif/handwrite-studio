import { firm, success, tap } from './haptics';
import NumberFlow from '@number-flow/react';
import { memo, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { AlertTriangle, AudioLines, ChevronDown, ChevronLeft, ChevronRight, Download, Mic, Pause, PenLine, Play, RotateCw, Save, Sparkles, Star, Trash2, X } from 'lucide-react';
import { download, safeName } from './export';
import { adsAvailable } from './nativeAds';
import { adBreak } from './AdChoice';
import { clock, LANGUAGES, LectureRecorder, lectureDocumentTitle, lectureSupported, lectureText, lectureTitle, paragraphs, ROOMS, timeOfDay, type AIStatus, type Availability, type Lecture, type Room } from './lecture';
import { SUBJECTS, subjectTerms } from './subjects';
import { getLang, locale as uiLocale, t } from './i18n';
import { ask } from './ask';
import { forDevice } from './device';

type Props = { onClose: () => void; onDocument: (title: string, text: string) => void; notify?: (s: string) => void };

/** The red stop button in the banner: the sheet opens and ends the recording right away (then shows the end screen). */
let pendingStop = false;
export const requestStop = () => { pendingStop = true; };
const running = (l: Lecture | null | undefined) => !!l && (l.state === 'recording' || l.state === 'paused');
const stored = (key: string, fallback: string) => { try { return localStorage.getItem(key) || fallback; } catch { return fallback; } };
const remember = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* private mode */ } };
const roomLabel = (r?: string) => ROOMS.find(x => x.id === r)?.label;
const langLabel = (l?: string) => LANGUAGES.find(x => x.id === l)?.label;
const subjectLabel = (s?: string) => s && s !== 'general' ? SUBJECTS.find(x => x.id === s)?.label : undefined;
const shortDate = (l: Pick<Lecture, 'startedAt'>) => new Date(l.startedAt || Date.now()).toLocaleDateString(uiLocale(), { weekday: 'short', day: '2-digit', month: '2-digit' });

/**
 * The running transcription (or null), kept up to date from the native recorder.
 * One shared subscription for the whole app: the recorder sends small updates several times a second
 * (level, live words) and the full text only when it changed, so nothing else has to re-render.
 */
let liveNow: Lecture | null = null;
const liveSubs = new Set<() => void>();
let liveStarted = false;
function setLiveNow(l: Lecture | null) {
  if (l && !running(l)) l = null;
  // Updates without the text keep the text that is already here (same array, so lists need not redraw).
  if (l && !l.passages) l = { ...l, passages: liveNow && liveNow.id === l.id ? liveNow.passages : [] };
  if (l && liveNow && liveNow.id === l.id && liveNow.passages.length === l.passages.length && liveNow.passages.at(-1)?.end === l.passages.at(-1)?.end) l = { ...l, passages: liveNow.passages };
  if (l && liveNow && liveNow.id === l.id && liveNow.markers.length === l.markers.length) l = { ...l, markers: liveNow.markers };
  liveNow = l;
  liveSubs.forEach(fn => fn());
}
function startLive() {
  if (liveStarted || !lectureSupported()) return;
  liveStarted = true;
  const read = () => { void LectureRecorder.current().then(setLiveNow).catch(() => undefined); };
  read();
  void LectureRecorder.addListener('change', setLiveNow);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') read(); });
}
const subscribeLive = (fn: () => void) => { startLive(); liveSubs.add(fn); return () => { liveSubs.delete(fn); }; };
export function useLiveLecture() {
  const live = useSyncExternalStore(subscribeLive, () => liveNow);
  return [live, setLiveNow] as const;
}
/** Only whether a transcription is running: screens that need no more do not redraw on every update. */
export function useLiveRunning() {
  return useSyncExternalStore(subscribeLive, () => !!liveNow);
}

/** Duration that counts up smoothly between the native updates. */
function useTicking(l: Lecture) {
  const paused = l.state !== 'recording', [now, setNow] = useState(Date.now()), base = useRef({ at: Date.now(), d: l.duration });
  useEffect(() => { base.current = { at: Date.now(), d: l.duration }; }, [l.duration, l.state]);
  useEffect(() => { if (paused) return; const t = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(t); }, [paused]);
  return paused ? l.duration : base.current.d + (now - base.current.at) / 1000;
}

/** Recent input levels (newest last) for the waveforms. */
function useLevels(l: Lecture, count: number) {
  const [levels, setLevels] = useState<number[]>(() => Array(count).fill(0));
  useEffect(() => { if (l.state === 'recording') setLevels(v => [...v.slice(1 - count), Math.max(.04, Math.min(1, (l.level || 0) * 1.6))]); }, [l.level, l.duration, l.state, count]);
  return levels;
}

/** The last thing that was said, for the banner on the home screen. */
function lastWords(l: Lecture) {
  const text = (l.volatile || paragraphs(l).at(-1)?.text || '').trim();
  return text.length > 110 ? `… ${text.slice(-110).replace(/^\S*\s/, '')}` : text;
}

/**
 * „Mitschreiben“: start, leave the app if you like, and get the spoken text as a
 * document afterwards. Speech recognition runs on the iPad; nothing is uploaded.
 */
export function LectureSheet({ onClose, onDocument, notify }: Props) {
  const [live, setLive] = useLiveLecture();
  const [review, setReview] = useState<Lecture | null>(null);
  const [saved, setSaved] = useState<Lecture[]>([]);
  const [avail, setAvail] = useState<Availability | null>(null);
  const [locale, setLocale] = useState(() => stored('hs-tr-locale', getLang() === 'en' ? 'en-US' : 'de-DE'));
  const [room, setRoom] = useState<Room>(() => stored('hs-tr-room', 'classroom') as Room);
  const [subject, setSubject] = useState('general'); // always starts at "Allgemein"
  const [consent, setConsent] = useState(false);
  const [liveText, setLiveText] = useState(() => stored('hs-tr-live', 'on') !== 'off');
  const [busy, setBusy] = useState(''), [error, setError] = useState('');
  const native = lectureSupported();

  const refreshSaved = async () => { if (native) setSaved((await LectureRecorder.saved()).lessons.filter(l => l.passages.length || l.hasAudio)); };
  useEffect(() => { void refreshSaved(); }, [native]);
  useEffect(() => { if (native) void LectureRecorder.availability({ locale }).then(setAvail).catch(() => setAvail(null)); }, [native, locale]);

  const run = async (label: string, fn: () => Promise<void>) => { setBusy(label); setError(''); try { await fn(); } catch (e) { setError(forDevice(t((e as Error).message || String(e)))); } finally { setBusy(''); } };
  const start = () => run(t('Wird gestartet …'), async () => {
    remember('hs-tr-locale', locale); remember('hs-tr-room', room); remember('hs-tr-live', liveText ? 'on' : 'off');
    let a = avail;
    if (!a?.microphone || !a?.speech) {
      const r = await LectureRecorder.requestAccess();
      if (!r.microphone || !r.speech) throw new Error(forDevice(t('Ohne Mikrofon und Spracherkennung geht es nicht. Du kannst beides in den iPad-Einstellungen unter „Handwritten“ erlauben.')));
      a = await LectureRecorder.availability({ locale }); setAvail(a);
    }
    // An ad break before the recording starts (the app is free); “Cancel” cancels the start.
    if (adsAvailable()) { setBusy(t('Werbung …')); const go = await adBreak({ kind: 'record' }); setBusy(t('Wird gestartet …')); if (!go) return; }
    // The microphone normally starts at once; say so clearly if the system keeps it blocked.
    const slow = setTimeout(() => setError(t('Das Mikrofon startet gerade nicht. Schließe andere Apps, die das Mikrofon nutzen (z. B. Anrufe oder Sprachmemos), und versuche es erneut.')), 12000);
    // The built-in vocabulary is German: only useful when German is spoken.
    // Foreign-language lessons (English, French, Spanish) mix German and the other language: German is recognised
    // live; afterwards both languages are recognised and the more confident one wins sentence by sentence.
    // The foreign words only go to the foreign recogniser, otherwise German speech gets "anglicised".
    const second = locale.startsWith('de') ? SECOND_LANGUAGE[subject] : undefined;
    const terms = !locale.startsWith('de') ? [] : second ? subjectTerms('general').slice(0, 90)
      : [...new Set([...subjectTerms(subject), ...(subject === 'general' ? [] : subjectTerms('general'))])].slice(0, 90);
    const secondTerms = second ? subjectTerms(subject).slice(0, 90) : undefined;
    try { firm(); setLive(await LectureRecorder.start({ locale, room, subject, terms, live: liveText, ...(second ? { secondLocale: second, secondTerms } : {}) })); setError(''); } finally { clearTimeout(slow); }
    // No big live screen: the recording runs in the background, the bar at the top shows it everywhere.
    onClose(); notify?.(t('Die Aufnahme läuft. Oben siehst du sie als Balken.'));
  });
  const stop = () => run(t('Wird abgeschlossen …'), async () => {
    firm(); const done = await LectureRecorder.stop(); setLive(null); setReview(done);
    // Live text was off (or not ready): recognise the recording now, quickly with the iPad's own recogniser.
    if (done.id && done.hasAudio !== false && (!done.passages.length || done.missedText || done.secondLocale)) { setBusy(t('Text wird erkannt …')); try { setReview(await LectureRecorder.transcribeAudio({ id: done.id })); } catch { /* keep the recording; the buttons can retry */ } }
  });
  const persistTopic = async (l: Lecture) => { if (l.id) await LectureRecorder.setTopic({ id: l.id, topic: l.topic || '' }); };
  const toDocument = (l: Lecture, opts: { times: boolean; marks: boolean }) => run(t('Wird übernommen …'), async () => {
    onDocument(lectureDocumentTitle(l), lectureText(l, opts));
    if (l.id) await LectureRecorder.remove({ id: l.id }).catch(() => undefined);
  });
  const discard = async (l: Lecture) => { if (!l.id || !(await ask(t('Dieses Transkript endgültig löschen?'), { ok: t('Löschen') }))) return; void run('', async () => { await LectureRecorder.remove({ id: l.id! }); setReview(r => r?.id === l.id ? null : r); await refreshSaved(); }); };
  const exportText = (l: Lecture, opts: { times: boolean; marks: boolean }) => run(t('Wird exportiert …'), async () => { await persistTopic(l); await download(lectureText(l, opts), `${safeName(lectureDocumentTitle(l))}.txt`, 'text/plain'); exported.current = l.id || null; });
  // Leaving the end screen keeps the text; the recording is no longer needed and is deleted right away.
  const exported = useRef<string | null>(null);
  const dropAudio = async (l: Lecture) => { if (l.id && l.hasAudio !== false) await LectureRecorder.remove({ id: l.id, audioOnly: true }).catch(() => undefined); };
  const keep = () => { void run(t('Wird gespeichert …'), async () => { if (review) { await persistTopic(review); await dropAudio(review); } exported.current = null; onClose(); notify?.(t('Transkript gespeichert. Du findest es unter „Mitschreiben“.')); }); };
  const analyze = async (l: Lecture) => {
    if (!l.id) throw new Error(t('Das Transkript wurde nicht gefunden.'));
    await persistTopic(l); firm();
    return runAnalysis(l);
  };
  const analysisDone = (id: string, text: string) => setReview(v => v && v.id === id ? { ...v, analysis: text, analysisTopic: v.topic?.trim() } : v);
  // Opened from the analysis pill: show that transcript right away.
  useEffect(() => {
    const want = openRequest; if (!want || !native) return;
    void LectureRecorder.saved().then(r => { const l = r.lessons.find(x => x.id === want); if (l) setReview(l); else openRequest = null; }).catch(() => undefined);
  }, [native]);
  // Opened with the banner's stop button: end the recording at once and show the end screen.
  useEffect(() => { if (!pendingStop) return; pendingStop = false; if (native && live) void stop(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const err = error && <p className="tr-error" role="alert"><AlertTriangle size={16} />{error}</p>;
  if (native && review) return <Review lecture={review} busy={busy} error={err} onTopicChange={topic => setReview(r => r ? { ...r, topic } : r)} onBack={keep} onSave={keep} onExport={o => exportText(review, o)} onUse={o => toDocument(review, o)} onDiscard={() => discard(review)} onAnalyze={() => analyze(review)} onAnalysisDone={analysisDone} onUseAnalysis={(title, text) => onDocument(title, text)} />;

  return <div className="modal-backdrop" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
    <section className="modal lv-sheet tr-sheet" role="dialog" aria-modal="true" aria-labelledby="tr-title">
      {!native ? <><header className="lv-head"><div><span className="lv-eyebrow">{t('Mitschreiben')}</span><h2 id="tr-title">{t('Neues Transkript')}</h2></div><button className="icon-button" aria-label={t('Schließen')} onClick={onClose}><X size={20} /></button></header><div className="tr-body"><p className="tr-sub">{t('Mitschreiben ist in der iPad-App verfügbar.')}</p></div></>
        : live ? <Recordings live={live} busy={busy} saved={saved} onClose={onClose} onStop={stop} onOpen={setReview} onDelete={discard} error={err}
          onPause={() => run('', async () => { tap(); setLive(await LectureRecorder.pause()); })} onResume={() => run('', async () => { tap(); setLive(await LectureRecorder.resume()); })} />
        : <Intro liveText={liveText} setLiveText={setLiveText} avail={avail} locale={locale} setLocale={setLocale} room={room} setRoom={setRoom} subject={subject} setSubject={setSubject} consent={consent} setConsent={setConsent} busy={busy} onStart={start} onCancel={onClose} saved={saved} onOpen={setReview} onDelete={discard} error={err} />}
      {!native && err}
    </section>
  </div>;
}

function Intro(p: { liveText: boolean; setLiveText: (v: boolean) => void; avail: Availability | null; locale: string; setLocale: (l: string) => void; room: Room; setRoom: (r: Room) => void; subject: string; setSubject: (s: string) => void; consent: boolean; setConsent: (v: boolean) => void; busy: string; onStart: () => void; onCancel: () => void; saved: Lecture[]; onOpen: (l: Lecture) => void; onDelete: (l: Lecture) => void; error: ReactNode }) {
  const unavailable = p.avail && !p.avail.available;
  return <div className="tr-simple">
    <button className="icon-button tr-close" aria-label={t('Schließen')} onClick={p.onCancel}><X size={20} /></button>
    <div className="tr-hero">
      <span className="tr-hero-icon"><Mic size={26} strokeWidth={1.8} /></span>
      <h2 id="tr-title">{t('Neues Transkript')}</h2>
      <p>{t('Nimm den Unterricht auf. Die Aufnahme läuft im Hintergrund, auch wenn du andere Dinge machst.')}</p>
    </div>
    <label className="tr-field"><span>{t('Fach')}</span>
      <span className="tr-select"><select value={p.subject} onChange={e => p.setSubject(e.target.value)}>{SUBJECTS.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}</select><ChevronDown size={18} /></span>
    </label>
    <details className="tr-more">
      <summary><span>{t('Weitere Einstellungen')}</span><small>{langLabel(p.locale)} · {roomLabel(p.room)}{p.liveText ? '' : t(' · Live-Text aus')}</small><ChevronDown size={18} /></summary>
      <div className="tr-more-body">
        <label className="tr-field small"><span>{t('Sprache')}</span><span className="tr-select"><select value={p.locale} onChange={e => p.setLocale(e.target.value)}>{LANGUAGES.map(l => <option key={l.id} value={l.id}>{l.label}</option>)}</select><ChevronDown size={16} /></span></label>
        <div className="tr-field small"><span>{t('Raum')}</span>
          <div className="tr-segment" role="radiogroup" aria-label={t('Raum')}>{ROOMS.map(r => <button key={r.id} role="radio" aria-checked={p.room === r.id} className={p.room === r.id ? 'on' : ''} onClick={() => p.setRoom(r.id)}>{r.label}</button>)}</div>
          <small>{forDevice(ROOMS.find(r => r.id === p.room)?.hint || '')}</small>
        </div>
        <label className="tr-field small tr-switch-row"><span>{t('Live-Text während der Aufnahme')}<small>{t('Aus spart Akku. Der Text wird dann direkt nach der Aufnahme erkannt.')}</small></span><input type="checkbox" className="st-switch" checked={p.liveText} onChange={e => p.setLiveText(e.target.checked)} /></label>
      </div>
    </details>
    {unavailable && <p className="tr-sub">{p.avail!.reason ? forDevice(t(p.avail!.reason)) : forDevice(t('Die Spracherkennung ist auf diesem iPad nicht verfügbar.'))}</p>}
    <label className="tr-consent"><input type="checkbox" checked={p.consent} onChange={e => p.setConsent(e.target.checked)} />
      <span><strong>{t('Alle Anwesenden sind einverstanden')}</strong></span></label>
    {p.error}
    <button className="tr-start big" disabled={!p.consent || !!p.busy || !!unavailable} onClick={p.onStart}><span className="tr-rec-dot" aria-hidden="true" />{p.busy || t('Aufnahme starten')}</button>
    {p.saved.length > 0 && <details className="tr-more">
      <summary><span>{t('Gespeicherte Transkripte')}</span><small>{p.saved.length}</small><ChevronDown size={18} /></summary>
      <SavedList saved={p.saved} onOpen={p.onOpen} onDelete={p.onDelete} />
    </details>}
  </div>;
}

function SavedList(p: { saved: Lecture[]; onOpen: (l: Lecture) => void; onDelete: (l: Lecture) => void }) {
  return <div className="tr-saved">{p.saved.map(l => <div key={l.id} className="tr-saved-row">
    <span className="tr-saved-icon"><AudioLines size={16} /></span>
    <button onClick={() => p.onOpen(l)}><strong>{l.topic?.trim() || lectureTitle(l)}</strong><small>{l.topic?.trim() ? `${lectureTitle(l)} · ` : ''}{clock(l.duration)} · {l.passages.length ? (paragraphs(l).length === 1 ? t('1 Absatz') : t('{n} Absätze', { n: paragraphs(l).length })) : t('kein Text')}</small></button>
    <span className="tr-saved-subject">{subjectLabel(l.subject) || t('Allgemein')}</span>
    <button className="tr-pillbtn small" onClick={() => p.onOpen(l)}>{t('Öffnen')}</button>
    <button className="tr-round small" aria-label={t('Transkript löschen')} onClick={() => p.onDelete(l)}><Trash2 size={16} /></button>
  </div>)}</div>;
}

/** „Mitschreiben“ while a recording runs: the running one on top (red stop button instead of „Öffnen“), the saved ones below. */
function Recordings(p: { live: Lecture; busy: string; saved: Lecture[]; error: ReactNode; onClose: () => void; onStop: () => void; onPause: () => void; onResume: () => void; onOpen: (l: Lecture) => void; onDelete: (l: Lecture) => void }) {
  const shown = useTicking(p.live), paused = p.live.state === 'paused', levels = useLevels(p.live, 18);
  const meta = [subjectLabel(p.live.subject) || t('Allgemein'), roomLabel(p.live.room)].filter(Boolean).join(' · ');
  return <div className="tr-simple tr-list">
    <button className="icon-button tr-close" aria-label={t('Schließen')} onClick={p.onClose}><X size={20} /></button>
    <div className="tr-list-head"><span className="lv-eyebrow">{t('Mitschreiben')}</span><h2 id="tr-title">{t('Transkripte')}</h2></div>
    <div className={`tr-running ${paused ? 'paused' : ''}`}>
      <span className="tr-running-dot"><span className="tr-rec-dot" /></span>
      <div className="tr-running-text"><strong>{paused ? t('Aufnahme pausiert') : t('Aufnahme läuft')}</strong><small>{t('Seit')} {timeOfDay(p.live.startedAt, 0)} · {meta}</small></div>
      <span className="tr-running-wave" aria-hidden="true">{levels.map((v, i) => <i key={i} style={{ height: `${Math.round(4 + v * 22)}px` }} />)}</span>
      <output className="tr-running-clock" aria-label={t('Dauer')}>{clock(shown)}</output>
      {paused ? <button className="tr-round small" onClick={p.onResume} disabled={!!p.busy} aria-label={t('Fortsetzen')}><Play size={16} fill="currentColor" /></button>
        : <button className="tr-round small" onClick={p.onPause} disabled={!!p.busy} aria-label={t('Pausieren')}><Pause size={16} fill="currentColor" /></button>}
      <button className="tr-stop small" onClick={p.onStop} disabled={!!p.busy} aria-label={t('Aufnahme beenden')} title={t('Beenden')}><span /></button>
    </div>
    {p.busy && <p className="tr-sub tr-busy">{p.busy}</p>}
    {p.error}
    <h3 className="tr-list-sub">{t('Gespeicherte Transkripte')}</h3>
    {p.saved.length ? <SavedList saved={p.saved} onOpen={p.onOpen} onDelete={p.onDelete} /> : <p className="tr-sub">{t('Noch keine gespeicherten Transkripte.')}</p>}
  </div>;
}

/** Foreign-language subjects: the lesson mixes German with this language. */
const SECOND_LANGUAGE: Record<string, string> = { english: 'en-US', french: 'fr-FR', spanish: 'es-ES' };

function Review(p: { lecture: Lecture; busy: string; error: ReactNode; onTopicChange: (topic: string) => void; onBack: () => void; onSave: () => void; onExport: (o: { times: boolean; marks: boolean }) => void; onUse: (o: { times: boolean; marks: boolean }) => void; onDiscard: () => void; onAnalyze: () => Promise<string>; onAnalysisDone: (id: string, text: string) => void; onUseAnalysis: (title: string, text: string) => void }) {
  const l = p.lecture, items = paragraphs(l), empty = !items.length;
  const [times, setTimes] = useState(false), [marks, setMarks] = useState(true), [next, setNext] = useState(false);
  useEffect(() => { if (!next) return; const close = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest('.tr-next')) setNext(false); }; document.addEventListener('pointerdown', close); return () => document.removeEventListener('pointerdown', close); }, [next]);
  const end = l.startedAt ? timeOfDay(l.startedAt, l.duration) : '';
  return <div className="tr-screen review" role="dialog" aria-modal="true" aria-label={t('Transkript fertig')}>
    <header className="tr-top">
      <button className="tr-round ghost" onClick={p.onBack} aria-label={t('Zurück')}><ChevronLeft size={24} /></button>
      <span className="tr-gap" />
      <button className="tr-pillbtn" onClick={p.onDiscard} disabled={!!p.busy}>{t('Verwerfen')}</button>
      <div className="tr-next">
        <button className="tr-pillbtn primary" onClick={() => setNext(!next)} disabled={!!p.busy} aria-haspopup="menu" aria-expanded={next}>{p.busy || t('Weiter')}<ChevronRight size={17} /></button>
        {next && <div className="tr-menu" role="menu">
          <button role="menuitem" disabled={empty} onClick={() => { setNext(false); p.onUse({ times, marks }); }}><PenLine size={19} /><span><strong>{t('In Handschrift übernehmen')}</strong><small>{t('Als Dokument öffnen und in deiner Schrift schreiben')}</small></span></button>
          <button role="menuitem" disabled={empty} onClick={() => { setNext(false); p.onExport({ times, marks }); }}><Download size={19} /><span><strong>{t('Als Text exportieren')}</strong><small>{t('Textdatei teilen oder in „Dateien“ sichern')}</small></span></button>
          <button role="menuitem" onClick={() => { setNext(false); p.onSave(); }}><Save size={19} /><span><strong>{t('Speichern')}</strong><small>{t('Für später behalten')}</small></span></button>
        </div>}
      </div>
    </header>
    <div className="tr-review">
      <main className="tr-text">
        <div className="tr-doc">
          <div className="tr-doc-head"><h1>{t('Transkript')} · {shortDate(l)}</h1><span>{timeOfDay(l.startedAt, 0)}{end ? `–${end}` : ''} · {clock(l.duration)} · {empty ? t('kein Text') : (items.length === 1 ? t('1 Absatz') : t('{n} Absätze', { n: items.length }))}{l.markers.length ? ` · ${t('{n} markiert', { n: l.markers.length })}` : ''}</span></div>
          {p.busy === t('Text wird erkannt …') ? <p className="tr-hidden">{t('Der Text wird gerade aus der Aufnahme erkannt. Das dauert meist nur wenige Sekunden.')}</p> : empty && <p className="tr-hidden">{t('In dieser Aufnahme wurde kein Text erkannt.')}</p>}
          {items.map((it, i) => <div key={i} className={`tr-para ${it.marked ? 'marked' : ''}`}><time>{timeOfDay(l.startedAt, it.start)}</time><p>{it.text}</p></div>)}
        </div>
      </main>
      <aside className="tr-aside">
        <section className="tr-card tr-topic-card">
          <label htmlFor="tr-topic">{t('Thema')}</label>
          <input id="tr-topic" type="text" maxLength={120} value={l.topic || ''} onChange={e => p.onTopicChange(e.target.value)} placeholder={t('z. B. Die Französische Revolution')} />
          <small>{t('Das Thema steht im gespeicherten Transkript und wird in Handschrift übernommen.')}</small>
        </section>
        <details className="tr-more">
          <summary><span>{t('Beim Übernehmen')}</span><small>{[times && t('Uhrzeiten'), marks && t('„Wichtig:“')].filter(Boolean).join(' · ') || t('nur Text')}</small><ChevronDown size={18} /></summary>
          <div className="tr-more-body tr-rows">
            <label className="tr-row"><span>{t('Uhrzeiten vor Absätzen')}</span><input type="checkbox" checked={times} onChange={e => setTimes(e.target.checked)} /></label>
            <label className="tr-row"><span>{t('„Wichtig:“ vor markierten')}</span><input type="checkbox" checked={marks} onChange={e => setMarks(e.target.checked)} /></label>
          </div>
        </details>
        {p.error}
      </aside>
    </div>
    <Analysis lecture={l} empty={empty} onAnalyze={p.onAnalyze} onDone={p.onAnalysisDone} onUse={p.onUseAnalysis} />
  </div>;
}

/** "## Heading" lines, "- " bullets and paragraphs from the model's answer. */
function AnalysisText({ text }: { text: string }) {
  const blocks: ReactNode[] = []; let list: string[] = [];
  const flush = () => { if (list.length) { blocks.push(<ul key={blocks.length}>{list.map((x, i) => <li key={i}>{x}</li>)}</ul>); list = []; } };
  for (const raw of text.replace(/\*\*/g, '').split('\n')) {
    const line = raw.trim(); if (!line) continue;
    const bullet = /^([-•*]|\d+[.)])\s+/.exec(line);
    if (line.startsWith('#')) { flush(); blocks.push(<h3 key={blocks.length}>{line.replace(/^#+\s*/, '')}</h3>); }
    else if (bullet) list.push(line.slice(bullet[0].length));
    else { flush(); blocks.push(<p key={blocks.length}>{line}</p>); }
  }
  flush();
  return <div className="tr-ai-text">{blocks}</div>;
}
/** Plain text for the handwriting document: headings on their own line, bullets kept. */
const analysisPlain = (text: string) => text.replace(/\*\*/g, '').split('\n').map(x => x.trim().replace(/^#+\s*/, '').replace(/^[•*]\s+/, '- ')).join('\n').replace(/\n{3,}/g, '\n\n').trim();

// MARK: KI-Analyse als Auftrag, der weiterläuft, wenn man das Transkript verlässt

export type AnalysisJob = { id: string; topic: string; progress: number; state: 'running' | 'done' | 'error'; text?: string; error?: string };
let job: AnalysisJob | null = null, jobEvents = false, openRequest: string | null = null;
const jobListeners = new Set<() => void>();
const setJob = (j: AnalysisJob | null) => { job = j; jobListeners.forEach(f => f()); };
const subscribeJob = (f: () => void) => { jobListeners.add(f); return () => { jobListeners.delete(f); }; };
export const useAnalysisJob = () => useSyncExternalStore(subscribeJob, () => job);
export const clearAnalysisJob = () => setJob(null);
// Dev only: lets the browser preview show the pill (window.__hsJob({...})).
if (import.meta.env.DEV) (window as unknown as { __hsJob: typeof setJob }).__hsJob = setJob;
/** The pill was tapped: open this transcript with its analysis. */
export const requestAnalysisOpen = (id: string) => { openRequest = id; };

async function runAnalysis(l: Lecture): Promise<string> {
  if (!jobEvents) {
    jobEvents = true;
    void LectureRecorder.addListener('analysis', e => { if (job && job.id === e.id && job.state === 'running') setJob({ ...job, progress: Math.max(job.progress, e.progress) }); });
  }
  const topic = l.topic?.trim() || '';
  setJob({ id: l.id!, topic, progress: 0, state: 'running' });
  try {
    const r = await LectureRecorder.analyze({ id: l.id!, language: getLang(), subject: subjectLabel(l.subject) || '', topic });
    success(); setJob({ id: l.id!, topic, progress: 1, state: 'done', text: r.text });
    return r.text;
  } catch (e) {
    const m = (e as Error).message || '';
    setJob(m === 'Abgebrochen.' ? null : { id: l.id!, topic, progress: 0, state: 'error', error: m || 'Die KI-Analyse ist fehlgeschlagen. Versuche es noch einmal.' });
    throw e;
  }
}

/** Bottom right, everywhere in the app: progress of a running analysis, a tap opens the result. */
export function AnalysisPill({ onOpen }: { onOpen: (id: string) => void }) {
  const j = useAnalysisJob();
  if (!j) return null;
  const pct = Math.round(j.progress * 100);
  return <button className={`tr-ai-pill ${j.state}`} onClick={() => { tap(); onOpen(j.id); }} aria-label={j.state === 'done' ? t('KI-Analyse fertig') : t('KI-Analyse')}>
    {j.state === 'running' ? <span className="tr-ai-ring" style={{ ['--p' as string]: `${Math.max(3, pct)}%` }}><Sparkles size={15} /></span>
      : j.state === 'done' ? <span className="tr-ai-ring full"><Sparkles size={15} /></span>
        : <span className="tr-ai-ring err"><AlertTriangle size={15} /></span>}
    <span className="tr-ai-pill-text">
      <small>{j.topic || t('KI-Analyse')}</small>
      <b>{j.state === 'running' ? <>{t('KI-Analyse')} <NumberFlow value={pct} suffix=" %" /></> : j.state === 'done' ? t('Fertig – ansehen') : t('Fehlgeschlagen')}</b>
    </span>
    {j.state !== 'running' && <ChevronRight size={18} />}
  </button>;
}

/** „KI-Analyse“: the button in the bottom right corner of the end screen. Needs a topic first.
 *  The first time, the local model is downloaded (about 1.3 GB, Wi-Fi only); then the analysis starts by itself. */
function Analysis(p: { lecture: Lecture; empty: boolean; onAnalyze: () => Promise<string>; onDone: (id: string, text: string) => void; onUse: (title: string, text: string) => void }) {
  const l = p.lecture, topic = l.topic?.trim() || '';
  const [avail, setAvail] = useState<AIStatus | null>(null), [open, setOpen] = useState(false);
  const [hint, setHint] = useState(''), [error, setError] = useState(''), [wantRun, setWantRun] = useState(false), [adBusy, setAdBusy] = useState(false);
  const j = useAnalysisJob(), mine = j && j.id === l.id ? j : null;
  const progress = mine?.state === 'running' ? mine.progress : null;
  const fresh = !!l.analysis && l.analysisTopic === topic;
  useEffect(() => { void LectureRecorder.aiAvailability().then(setAvail).catch(() => setAvail(null)); }, []);
  useEffect(() => {
    const m = LectureRecorder.addListener('aiModel', e => setAvail(a => a ? { ...a, ...e } : a));
    return () => { void m.then(x => x.remove()); };
  }, []);
  // Opened from the pill: show the result (or the progress) at once.
  useEffect(() => { if (openRequest === l.id) { openRequest = null; setOpen(true); } }, [l.id]);
  // The analysis of this transcript has finished (here or while the student was elsewhere): show it.
  useEffect(() => {
    if (mine?.state === 'done' && mine.text) { p.onDone(l.id!, mine.text); setOpen(true); clearAnalysisJob(); }
    if (mine?.state === 'error') { setError(forDevice(t(mine.error || 'Die KI-Analyse ist fehlgeschlagen. Versuche es noch einmal.'))); setOpen(true); clearAnalysisJob(); }
  }, [mine?.state]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!hint) return; const id = setTimeout(() => setHint(''), 3500); return () => clearTimeout(id); }, [hint]);
  const start = async () => {
    if (j && j.state === 'running' && j.id !== l.id) { tap(); setHint(t('Es läuft schon eine KI-Analyse. Warte, bis sie fertig ist.')); return; }
    setError(''); setWantRun(false);
    // Like writing and recording, the AI analysis starts after an ad (the app is free).
    if (adsAvailable()) { setAdBusy(true); try { if (!(await adBreak({ kind: 'analysis' }))) return; } finally { setAdBusy(false); } }
    setOpen(true);
    try { await p.onAnalyze(); } catch (e) { if ((e as Error).message === 'Abgebrochen.') setOpen(false); }
  };
  const model = avail?.model ?? 'ready', loading = model === 'downloading' || model === 'checking';
  // The model has just arrived while the student waits: go straight on with the analysis.
  useEffect(() => { if (model === 'ready' && wantRun && open && progress === null) { success(); void start(); } }, [model]); // eslint-disable-line react-hooks/exhaustive-deps
  const fetchModel = async () => {
    firm(); setWantRun(true);
    try { setAvail(await LectureRecorder.downloadModel()); } catch (e) { tap(); setAvail(a => a ? { ...a, error: (e as Error).message || '' } : a); }
  };
  const press = () => {
    if (progress !== null) { setOpen(true); return; }
    if (p.empty) { tap(); setHint(t('In diesem Transkript ist kein Text.')); return; }
    if (!topic) {
      tap(); setHint(t('Gib zuerst das Thema der Stunde ein.'));
      const input = document.getElementById('tr-topic') as HTMLInputElement | null; input?.focus();
      input?.closest('.tr-topic-card')?.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'translateX(0)' }], { duration: 260, easing: 'ease-out' });
      return;
    }
    if (avail && !avail.available) { tap(); setHint(forDevice(t(avail.reason))); return; }
    if (fresh) { setOpen(true); return; }
    if (model !== 'ready') { firm(); setWantRun(true); setOpen(true); return; }
    void start();
  };
  const running = progress !== null;
  const gb = ((avail?.size || 1.28e9) / 1e9).toLocaleString(uiLocale(), { maximumFractionDigits: 1 });
  const setup = !running && !error && model !== 'ready';
  return <>
    {hint && <p className="tr-ai-hint" role="status">{hint}</p>}
    <button className={`tr-ai-fab ${!topic || p.empty ? 'locked' : ''} ${running || loading || adBusy ? 'running' : ''}`} aria-disabled={!topic || p.empty} disabled={adBusy} onClick={press}>
      {adBusy ? <><span className="tr-ai-spin" aria-hidden="true" />{t('Werbung …')}</> : running ? <><span className="tr-ai-spin" aria-hidden="true" /><NumberFlow value={Math.round((progress || 0) * 100)} suffix=" %" /></>
        : loading ? <><Download size={18} /><NumberFlow value={Math.round((avail?.progress || 0) * 100)} suffix=" %" /></>
          : <><Sparkles size={19} />{fresh ? t('KI-Analyse ansehen') : t('KI-Analyse')}</>}
    </button>
    {open && <div className="tr-ai-backdrop" onClick={e => { if (e.target === e.currentTarget && !running) setOpen(false); }}>
      <section className="tr-ai-sheet" role="dialog" aria-modal="true" aria-labelledby="tr-ai-title">
        <header><div><span className="lv-eyebrow">{t('KI-Analyse')}</span><h2 id="tr-ai-title">{topic}</h2></div>
          <button className="icon-button" aria-label={t('Schließen')} onClick={() => setOpen(false)}><X size={20} /></button></header>
        <div className="tr-ai-body">
          {running ? <div className="tr-ai-wait">
            <span className="tr-ai-orb" aria-hidden="true"><Sparkles size={26} /></span>
            <strong><NumberFlow value={Math.round((progress || 0) * 100)} suffix=" %" /></strong>
            <p>{t('Die KI liest das ganze Transkript und fasst es zusammen. Bei einer langen Stunde dauert das ein paar Minuten.')}</p>
            <div className="tr-ai-bar"><i style={{ width: `${Math.max(3, (progress || 0) * 100)}%` }} /></div>
            <small>{forDevice(t('Alles passiert auf diesem iPad, nichts wird hochgeladen.'))}</small>
            <small>{t('Du kannst dieses Fenster schließen und weiterarbeiten. Unten rechts siehst du den Fortschritt.')}</small>
            <div className="tr-ai-actions">
              <button className="tr-pillbtn" onClick={() => { tap(); void LectureRecorder.cancelAnalysis(); }}>{t('Abbrechen')}</button>
              <button className="tr-pillbtn primary" onClick={() => setOpen(false)}>{t('Weiterarbeiten')}</button>
            </div>
          </div>
            : error ? <div className="tr-ai-wait"><p className="tr-error" role="alert"><AlertTriangle size={16} />{error}</p><button className="tr-pillbtn primary" onClick={() => void start()}>{t('Noch einmal versuchen')}</button></div>
              : setup ? <div className="tr-ai-wait">
                <span className={`tr-ai-orb ${loading ? '' : 'still'}`} aria-hidden="true"><Download size={26} /></span>
                {loading ? <>
                  <strong><NumberFlow value={Math.round((avail?.progress || 0) * 100)} suffix=" %" /></strong>
                  <p>{model === 'checking' ? t('Das KI-Modell wird geprüft …') : t('Das KI-Modell wird geladen. Du kannst die App weiter benutzen, der Download läuft im Hintergrund weiter.')}</p>
                  <div className="tr-ai-bar"><i style={{ width: `${Math.max(3, (avail?.progress || 0) * 100)}%` }} /></div>
                  <small>{t('Danach startet die Analyse von selbst.')}</small>
                  {model === 'downloading' && <button className="tr-pillbtn" onClick={() => { tap(); setWantRun(false); void LectureRecorder.cancelDownload(); }}>{t('Anhalten')}</button>}
                </> : <>
                  <h3>{t('KI-Modell einmalig laden')}</h3>
                  <p>{forDevice(t('Für die KI-Analyse lädt Handwritten einmalig ein KI-Modell auf dieses iPad (etwa {gb} GB). Danach läuft die Analyse ohne Internet, und dein Transkript wird nicht hochgeladen.', { gb }))}</p>
                  {avail?.error && <p className="tr-error" role="alert"><AlertTriangle size={16} />{forDevice(t(avail.error))}</p>}
                  <button className="tr-pillbtn primary" onClick={() => void fetchModel()}><Download size={16} />{t('Jetzt laden ({gb} GB)', { gb })}</button>
                  <small>{t('Nur im WLAN.')}</small>
                </>}
              </div>
                : l.analysis ? <><AnalysisText text={l.analysis} /><p className="tr-ai-note">{forDevice(t('Erstellt von einem kleinen KI-Modell auf diesem iPad. Es kann Fehler machen, prüfe die Inhalte mit deinen Unterlagen und überarbeite sie selbst. Für eine genauere Analyse exportiere das Transkript über „Weiter“ → „Als Text exportieren“ und schicke die Textdatei selbst einer KI deiner Wahl.'))}</p></> : null}
        </div>
        {!running && !error && !setup && l.analysis && <footer>
          <button className="tr-pillbtn" onClick={() => void start()}><RotateCw size={16} />{t('Neu analysieren')}</button>
          <button className="tr-pillbtn primary" onClick={() => p.onUse(`${topic} – ${t('KI-Analyse')}`, analysisPlain(l.analysis!))}><PenLine size={16} />{t('In Handschrift übernehmen')}</button>
        </footer>}
      </section>
    </div>}
  </>;
}

/** Shown in the studio while a transcription runs and its screen is closed. */
export function LecturePill({ onOpen }: { onOpen: () => void }) {
  const [live] = useLiveLecture();
  if (!live) return null;
  return <LiveBadge live={live} className="tr-pill" onOpen={onOpen} />;
}

/** Small red dot, state and running time. */
export function LiveBadge({ live, onOpen, className }: { live: Lecture; onOpen: () => void; className: string }) {
  const shown = useTicking(live), paused = live.state === 'paused';
  return <button className={`${className} ${paused ? 'paused' : ''}`} onClick={onOpen} aria-label={`${paused ? t('Transkription pausiert') : t('Transkription läuft')}, ${clock(shown)} – ${t('öffnen')}`}>
    <span className="tr-rec-dot" aria-hidden="true" /><span>{paused ? t('Pausiert') : t('Transkription läuft')}</span><b>{clock(shown)}</b>
  </button>;
}

/** The bar at the top of the home screen while a transcription runs. */
export function LiveBanner({ live, onOpen }: { live: Lecture; onOpen: () => void }) {
  const shown = useTicking(live), paused = live.state === 'paused', levels = useLevels(live, 12), words = lastWords(live);
  const [flash, setFlash] = useState(false);
  const meta = [subjectLabel(live.subject), roomLabel(live.room)].filter(Boolean).join(' · ');
  const act = (fn: () => Promise<unknown>) => { void fn().catch(() => undefined); };
  return <div className={`tr-banner ${paused ? 'paused' : ''}`}>
    <button className="tr-banner-main" onClick={onOpen} aria-label={t('Transkripte öffnen')}>
      <span className="tr-banner-dot"><span className="tr-rec-dot" /></span>
      <span className="tr-banner-text">
        <span><strong><span className="tr-long">{paused ? t('Transkription pausiert') : t('Transkription läuft')}</span><span className="tr-short">{paused ? t('Pausiert') : t('Aufnahme läuft')}</span></strong><b>{clock(shown)}</b>{meta && <small>{meta}</small>}</span>
        <em>{flash ? t('Stelle als wichtig markiert') : paused ? <><span className="tr-long">{t('Gerade wird nichts aufgenommen.')}</span><span className="tr-short">{t('Nimmt nichts auf.')}</span></> : words || (live.prep === 'off' ? t('Nimmt auf · Live-Text aus, der Text kommt nach dem Beenden') : live.prep === 'loading' ? t('Spracherkennung wird vorbereitet, der Ton wird schon aufgenommen.') : t('Wartet auf Sprache …'))}</em>
      </span>
      <span className="tr-banner-wave" aria-hidden="true">{levels.map((v, i) => <i key={i} style={{ height: `${Math.round(4 + v * 24)}px` }} />)}</span>
    </button>
    <button className="tr-round small" aria-label={t('Stelle als wichtig markieren')} disabled={paused} onClick={() => act(async () => { await LectureRecorder.mark(); setFlash(true); setTimeout(() => setFlash(false), 1600); })}><Star size={18} /></button>
    <button className="tr-round small" aria-label={paused ? t('Fortsetzen') : t('Pausieren')} onClick={() => act(() => paused ? LectureRecorder.resume() : LectureRecorder.pause())}>{paused ? <Play size={16} fill="currentColor" /> : <Pause size={16} fill="currentColor" />}</button>
    <button className="tr-stop small" aria-label={t('Aufnahme beenden')} title={t('Beenden')} onClick={() => { requestStop(); onOpen(); }}><span /></button>
  </div>;
}
