import { Capacitor } from '@capacitor/core';

/** The Android app (Google Play). The web code is the same; only the iPad's own native parts are missing there. */
export const isAndroid = () => Capacitor.getPlatform() === 'android';

/** iPhone (or iPod) or an Android phone: the app runs there too, but own handwritings are made on a tablet. `?phone` simulates it in the browser. */
export function isPhone() {
  try { if (import.meta.env.DEV && new URLSearchParams(location.search).has('phone')) return true; } catch { /* no location */ }
  if (typeof navigator === 'undefined') return false;
  return /iPhone|iPod/.test(navigator.userAgent) || (isAndroid() && /Mobile/.test(navigator.userAgent));
}

/** On the iPhone, texts that speak of „the iPad“ (the device you hold) say „iPhone“ instead. */
export const forDevice = (s: string) => (isPhone() ? s.replace(/iPad/g, 'iPhone') : s);

/**
 * Android: the texts are written for the iPad. Every translated text speaks of „Tablet“/„Handy“ and „Stift“ instead
 * (called from t(), so no text has to be duplicated). Apple-only features are hidden on Android anyway.
 */
export function forAndroid(s: string, en: boolean) {
  if (!s.includes('iP') && !s.includes('Apple Pencil')) return s;
  const tablet = en ? 'tablet' : 'Tablet', phone = en ? 'phone' : 'Handy', pen = en ? 'stylus' : 'Stift';
  return s.replace(/iPad/g, isPhone() ? phone : tablet).replace(/iPhone/g, phone).replace(/Apple Pencil/g, pen);
}
