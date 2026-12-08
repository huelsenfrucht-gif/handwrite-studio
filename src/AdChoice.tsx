import { toast } from 'sonner';
import { adsAvailable, showInterstitialAd } from './nativeAds';
import { coinsEnabled, openCoins, spendCoin } from './coins';
import { CoinIcon } from './CoinSheet';
import { t } from './i18n';

/**
 * The ad before an action: no choice, the ad simply plays (always muted, see nativeAds.ts)
 * and the action starts once it is closed. Used before writing,
 * starting a transcription, starting an AI analysis, creating a handwriting, saving and loading a backup.
 *
 * Full-screen ads (interstitials, often videos – the length is decided by Google) are used
 * here, because Google allows rewarded videos only when the user chooses to watch them.
 * Coins (coins.ts): whoever collected coins by choice spends one instead of the ad.
 */
export type AdReason = { kind: 'write'; pages: number } | { kind: 'record' } | { kind: 'profile' } | { kind: 'backup' } | { kind: 'restore' } | { kind: 'analysis' };

const NUDGE = 'hs-coin-nudge';
const day = () => new Date().toDateString();

/** Try to show an ad first, but never block an action when AdMob has no ad to serve. */
export async function adBreak(_reason: AdReason): Promise<boolean> {
  if (!adsAvailable()) return true;
  if (coinsEnabled()) {
    const left = spendCoin();
    if (left !== null) {
      toast(left === 0 ? t('Letzte Münze eingelöst, keine Werbung. Neue Münzen sammelst du unter „Münzen“.') : left === 1 ? t('Münze eingelöst, keine Werbung. Noch 1 Münze.') : t('Münze eingelöst, keine Werbung. Noch {n} Münzen.', { n: left }),
        { id: 'hs-coin', icon: <CoinIcon size={18} />, ...(left === 0 ? { action: { label: t('Aufladen'), onClick: openCoins } } : {}) });
      return true;
    }
  }
  const shown = await showInterstitialAd();
  // Once a day after an ad: a reminder that coins could have saved it.
  if (shown && coinsEnabled()) {
    let last: string | null = null; try { last = localStorage.getItem(NUDGE); } catch { /* private mode */ }
    if (last !== day()) {
      try { localStorage.setItem(NUDGE, day()); } catch { /* private mode */ }
      toast(t('Mit Münzen fällt diese Werbung weg. Sammle sie vorab, zum Beispiel zu Hause.'), { icon: <CoinIcon size={18} />, duration: 7000, action: { label: t('Aufladen'), onClick: openCoins } });
    }
  }
  if (!shown) console.warn('[AdMob] Ad unavailable; continuing the action.');
  return true;
}
