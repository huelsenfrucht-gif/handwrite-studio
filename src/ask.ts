import { t } from './i18n';

/**
 * In-app replacement for window.confirm(): the system dialog in the iOS app shows Capacitor's
 * fixed English buttons ("Cancel"/"Ok"). This one matches the app's design and language.
 * Resolves true for the confirming button (or Enter), false for Abbrechen, Escape or a tap outside.
 */
export function ask(message: string, options: { ok?: string; cancel?: string } = {}): Promise<boolean> {
  if (typeof document === 'undefined') return Promise.resolve(false);
  return new Promise(resolve => {
    const before = document.activeElement as HTMLElement | null;
    const backdrop = document.createElement('div');
    backdrop.className = 'hs-ask-backdrop';
    const box = document.createElement('div');
    box.className = 'hs-ask';
    box.setAttribute('role', 'alertdialog');
    box.setAttribute('aria-modal', 'true');
    const text = document.createElement('p');
    text.id = `hs-ask-${Date.now()}`;
    text.textContent = message;
    box.setAttribute('aria-labelledby', text.id);
    const actions = document.createElement('div');
    actions.className = 'hs-ask-actions';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'hs-ask-cancel';
    cancel.textContent = options.cancel || t('Abbrechen');
    const confirm = document.createElement('button');
    confirm.type = 'button';
    confirm.className = 'hs-ask-ok';
    confirm.textContent = options.ok || t('OK');
    actions.append(cancel, confirm);
    box.append(text, actions);
    backdrop.append(box);

    let settled = false;
    const finish = (value: boolean) => {
      if (settled) return;
      settled = true;
      document.removeEventListener('keydown', onKey, true);
      backdrop.remove();
      before?.focus?.({ preventScroll: true });
      resolve(value);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(false); }
      else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); finish(true); }
    };
    cancel.addEventListener('click', () => finish(false));
    confirm.addEventListener('click', () => finish(true));
    backdrop.addEventListener('pointerdown', e => { if (e.target === backdrop) finish(false); });
    document.addEventListener('keydown', onKey, true);
    document.body.append(backdrop);
    confirm.focus({ preventScroll: true });
  });
}
