import { Capacitor, registerPlugin } from '@capacitor/core';

export type DocBox = { x: number; y: number; width: number; height: number };
export type DocBlock = DocBox & ({ kind: 'table'; rows: string[][] } | { kind: 'text'; lines: (DocBox & { text: string })[] });
export type VisionLine = { text: string; confidence: number; x: number; y: number; width: number; height: number };
interface HandwriteNativePlugin {
  recognizeText(options: { image: string; languages?: string[] }): Promise<{ lines: VisionLine[] }>;
  takeSharedImages(): Promise<{ images: string[] }>;
  recognizeDocument(options: { image: string }): Promise<{ blocks: DocBlock[] }>;
  adContext(): Promise<{ distribution: 'debug' | 'testflight' | 'appstore' | 'play'; storageConsent?: boolean }>;
  /** Android only: „Speichern unter“ for a file in the app's cache (backups). */
  saveFile(options: { uri: string; name: string; mime: string }): Promise<{ saved: boolean }>;
  takePendingAction(): Promise<{ action?: 'new' | 'record' }>;
  teacherApp(options: { app?: string }): Promise<{ app: string }>;
  solveSync(options: Record<string, unknown>): Promise<void>;
  solveTake(): Promise<{ charges: string[] }>;
  solveNotifications(): Promise<{ granted: boolean }>;
  /** 64 hex characters from the keychain; survives reinstalling the app (invite friends). */
  inviteKey(): Promise<{ key: string }>;
}

/** The app's own Swift plugin (ios/App/App/HandwriteNativePlugin.swift). */
export const HandwriteNative = registerPlugin<HandwriteNativePlugin>('HandwriteNative');
// Registered in Swift (MainViewController) and present in every iOS build; isPluginAvailable() does not see
// plugins registered that way, so all calls below are guarded with try/catch instead.
// True only in the iPad/iPhone app: Vision, widgets, sharing from Photos, „Mitschreiben“ and the teacher button
// are built for iOS only. The Android app (Google Play) has only adContext (android/…/HandwriteNativePlugin.java).
export const hasNative = () => Capacitor.getPlatform() === 'ios';
/** Any app build (iOS or Android), as opposed to the website: ads, offline notice, saving through the share sheet. */
export const isApp = () => Capacitor.isNativePlatform();

/** Apple Vision text recognition; lines in normalised image coordinates (top-left origin). */
export async function visionText(canvas: HTMLCanvasElement): Promise<VisionLine[] | null> {
  if (!hasNative()) return null;
  try {
    const image = canvas.toDataURL('image/jpeg', .9).split(',')[1];
    return (await HandwriteNative.recognizeText({ image, languages: ['de-DE', 'en-US'] })).lines;
  } catch { return null; }
}

/** Photos shared from the Photos app via "Teilen → Handwritten". */
export async function takeSharedImages(): Promise<File[]> {
  if (!hasNative()) return [];
  try {
    const { images } = await HandwriteNative.takeSharedImages();
    return images.map((b64, i) => { const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0)); return new File([bytes], `Geteiltes Foto ${i + 1}.jpg`, { type: 'image/jpeg' }); });
  } catch { return []; }
}

/** What a home-screen widget asked for ("new" = new blank document, "record" = open „Mitschreiben“); taken once. */
export async function takePendingAction(): Promise<'new' | 'record' | null> {
  if (!hasNative()) return null;
  try { return (await HandwriteNative.takePendingAction()).action ?? null; } catch { return null; }
}

/** What the teacher button does: only pause ("none") or switch to an app (ids shared with TeacherButtonIntent.swift).
 * The first ones are shown at once, the rest behind „Mehr“. */
export const TEACHER_APPS = [
  { id: 'none', label: 'Keine App' }, { id: 'goodnotes', label: 'Goodnotes' }, { id: 'notes', label: 'Notizen' },
  { id: 'freeform', label: 'Freeform' }, { id: 'files', label: 'Dateien' },
  { id: 'onenote', label: 'OneNote' }, { id: 'word', label: 'Word' }, { id: 'googledocs', label: 'Google Docs' },
  { id: 'teams', label: 'Teams' }, { id: 'books', label: 'Bücher' },
] as const;
export const TEACHER_APPS_SHOWN = 5;
/** Reads (no argument) or sets the app the teacher button opens. */
export async function teacherApp(app?: string): Promise<string> {
  if (!hasNative()) return app || 'goodnotes';
  try { return (await HandwriteNative.teacherApp(app ? { app } : {})).app; } catch { return app || 'goodnotes'; }
}

/** iPadOS 26 document reading: paragraphs, exact lines and tables; null when not available. */
export async function visionDocument(canvas: HTMLCanvasElement): Promise<DocBlock[] | null> {
  if (!hasNative()) return null;
  try { const image = canvas.toDataURL('image/jpeg', .92).split(',')[1]; const { blocks } = await HandwriteNative.recognizeDocument({ image }); return blocks?.length ? blocks : null; } catch { return null; }
}
