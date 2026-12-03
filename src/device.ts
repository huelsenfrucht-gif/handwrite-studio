/** iPhone (or iPod): the app runs there too, but own handwritings are made on the iPad only. `?phone` simulates it in the browser. */
export function isPhone() {
  try { if (import.meta.env.DEV && new URLSearchParams(location.search).has('phone')) return true; } catch { /* no location */ }
  return typeof navigator !== 'undefined' && /iPhone|iPod/.test(navigator.userAgent);
}

/** On the iPhone, texts that speak of „the iPad“ (the device you hold) say „iPhone“ instead. */
export const forDevice = (s: string) => (isPhone() ? s.replace(/iPad/g, 'iPhone') : s);
