/**
 * Android's back button (or back gesture). MainActivity asks window.hsBack() first:
 * - an open window (dialog, settings, tour …) closes, like Escape on a keyboard or a tap next to it;
 * - in a document it goes back to the library;
 * - otherwise it returns false and Android only moves the app to the background (nothing is closed or lost).
 */
export function installAndroidBack() {
  (window as unknown as { hsBack: () => boolean }).hsBack = () => {
    const open = document.querySelector('[aria-modal="true"], .modal-backdrop');
    if (open) {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      // Windows that do not listen to Escape close with a tap next to them (their backdrop).
      requestAnimationFrame(() => { if (open.isConnected && open.classList.contains('modal-backdrop')) (open as HTMLElement).click(); });
      return true;
    }
    const home = document.querySelector<HTMLElement>('.library-home');
    if (home) { home.click(); return true; }
    return false;
  };
}
