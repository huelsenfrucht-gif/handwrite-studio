import { Capacitor } from '@capacitor/core';
import { HandwriteNative } from './native';
import { setCoinsEnabled } from './coins';

/**
 * Google AdMob ads for the native iOS and Android apps (the website keeps using AdSense).
 * Android: debug builds (Android Studio/Gradle) use test ads, every release build (Play) real ones.
 *
 * AdMob app and interstitial IDs belong to Handwritten in the publisher account.
 * Only Xcode (debug) builds use Google's test ads. TestFlight and App Review builds cannot be told apart
 * and Apple rejects visible test ads as a beta feature, so they show real ads: the owner's own iPads are
 * registered as test devices in AdMob instead. Never tap a live ad on an unregistered device.
 * The app ID is set in ios/App/App/Info.plist (GADApplicationIdentifier).
 *
 * Placement (no banners): a full-screen ad, without a choice, before writing in handwriting,
 * starting a transcription, creating a handwriting and saving/loading a backup.
 * Every ad starts muted (the app is used in class).
 * Exports themselves are free of ads.
 * Ad length is decided by Google; never several full-screen ads in a row. Only the coin shop plays rewarded
 * ads one after another, because the user chose a pack of several (coins.ts COIN_PACKS).
 */
export const ADMOB = {
  interstitialId: 'ca-app-pub-4627275022118882/4303920438',
  // Android (Google Play): its own app „Handwritten“ (Android) in AdMob; the app ID is in android/variables.gradle.
  androidInterstitialId: 'ca-app-pub-4627275022118882/6831769010',
  // Ads with a reward (one coin each, see coins.ts): chosen freely in „Münzen“. Empty would hide coins in store builds
  // (Xcode/debug builds use Google's test unit anyway). Create the units in AdMob as „Anzeige mit Prämie“.
  rewardedId: 'ca-app-pub-4627275022118882/5638779294',
  androidRewardedId: 'ca-app-pub-4627275022118882/3403498190',
};
const android = () => Capacitor.getPlatform() === 'android';
const unitId = () => (android() ? ADMOB.androidInterstitialId : ADMOB.interstitialId);
const rewardedUnitId = () => (android() ? ADMOB.androidRewardedId : ADMOB.rewardedId);
// Browser preview with ?ads (dev only): coins work without real ads.
if (!Capacitor.isNativePlatform() && import.meta.env.DEV && typeof location !== 'undefined' && location.search.includes('ads')) setCoinsEnabled(true);
const store = (k: string, v?: string) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { /* private mode */ } return null; };
/** Users under 16 (set in the settings): no personalised ads, no tracking prompt (Art. 8 DSGVO). */
export const isUnder16 = () => store('hs-under16') === '1';
export const setUnder16 = (on: boolean) => { store('hs-under16', on ? '1' : '0'); };
// Xcode builds request Google's test ads, every distributed build (TestFlight, App Review, App Store) real ones.
// The app finds out itself where it comes from (HandwriteNative.adContext), so no build switch
// can be forgotten. With isTesting the plugin replaces our ad unit with Google's test unit.
let TESTING = true;
// TestFlight builds show no ads at all for now (only the owner's test devices use them); consent and the
// tracking prompt still run, so App Review sees the full flow. App Store builds always show real ads.
// To show ads in TestFlight again, set this to false and upload a new build.
const PAUSE_TESTFLIGHT_ADS = true;
let PAUSED = false;

type AdMobModule = typeof import('@capacitor-community/admob');
let mod: Promise<AdMobModule> | undefined, ready: Promise<boolean> | undefined, loading: Promise<boolean> | undefined;
let interstitialReady = false, retries = 0, rewardedReady = false, rewardedLoading: Promise<boolean> | undefined;
const load = () => (mod ??= import('@capacitor-community/admob'));
const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

/** Asks for consent (GDPR form and Apple's tracking prompt) once, then starts AdMob. */
export function initAds(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return Promise.resolve(false);
  return (ready ??= (async () => {
    try {
      const { AdMob, AdmobConsentStatus } = await load();
      const context = await HandwriteNative.adContext().catch(() => null);
      TESTING = context?.distribution === 'debug';
      PAUSED = (PAUSE_TESTFLIGHT_ADS && context?.distribution === 'testflight') || (!TESTING && !unitId());
      // Coins need an ad unit with rewards; TestFlight (no ads at all) hands them out without an ad.
      setCoinsEnabled(TESTING || PAUSED || !!rewardedUnitId());
      const { MaxAdContentRating } = await load(), minor = isUnder16();
      const consent = await AdMob.requestConsentInfo({ tagForUnderAgeOfConsent: minor });
      const finalConsent = consent.isConsentFormAvailable && consent.status === AdmobConsentStatus.REQUIRED
        ? await AdMob.showConsentForm() : consent;
      if (!finalConsent.canRequestAds) return false;
      // Apple's tracking prompt (Android has none: the plugin answers „authorized“ there without asking).
      const tracking = await AdMob.trackingAuthorizationStatus();
      // Under 16: no tracking prompt at all; ads stay non-personalised.
      // Declined in Google's form: do not ask a second time with Apple's tracking prompt.
      const declined = (await HandwriteNative.adContext().catch(() => null))?.storageConsent === false;
      if (!minor && !declined && tracking.status === 'notDetermined') await AdMob.requestTrackingAuthorization();
      // School app: only ads rated for general audiences with parental guidance.
      await AdMob.initialize({ initializeForTesting: TESTING, tagForUnderAgeOfConsent: minor, maxAdContentRating: MaxAdContentRating.ParentalGuidance });
      await mute();
      if (!PAUSED) { void prepareInterstitial(); if (rewardedUnitId() || TESTING) void prepareRewarded(); }
      return true;
    } catch (error) { console.warn('[AdMob] Initialization failed', error); return false; }
  })().then(ok => { if (!ok) ready = undefined; return ok; }));
}

/** Ads always start without sound: the app is used in class. Set before every ad, to be safe. */
async function mute() {
  try { const { AdMob } = await load(); await AdMob.setApplicationMuted({ muted: true }); await AdMob.setApplicationVolume({ volume: 0 }); } catch { /* older SDK: nothing to do */ }
}

function prepareInterstitial() {
  return (loading ??= (async () => {
    try { const { AdMob } = await load(); await AdMob.prepareInterstitial({ adId: unitId(), isTesting: TESTING }); interstitialReady = true; retries = 0; }
    catch (error) {
      interstitialReady = false; console.warn('[AdMob] Interstitial load failed', error);
      // Try again a little later (slow network, no ad at the moment), so the next action has one ready.
      retries = Math.min(retries + 1, 5); setTimeout(() => { if (!interstitialReady && !PAUSED) void prepareInterstitial(); }, 20000 * retries);
    }
    finally { loading = undefined; }
    return interstitialReady;
  })());
}

/**
 * Returns true only after an interstitial was actually shown and dismissed.
 * The caller may continue when AdMob has no ad to serve. An attempted ad must
 * never block the app indefinitely, including during AdMob's review period.
 */
export async function showInterstitialAd(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return true;
  if (!(await initAds())) return false;
  if (PAUSED) return false;
  // An ad is loaded ahead of time. If none is ready, wait only briefly: the action must not hang.
  if (!interstitialReady) await Promise.race([prepareInterstitial(), wait(2500)]);
  if (!interstitialReady) return false;
  let handles: { remove: () => Promise<void> }[] = [];
  try {
    const { AdMob, InterstitialAdPluginEvents } = await load();
    interstitialReady = false;
    let finish = (_shown: boolean) => {};
    const closed = new Promise<boolean>(resolve => { finish = resolve; });
    handles = await Promise.all([AdMob.addListener(InterstitialAdPluginEvents.Dismissed, () => finish(true)), AdMob.addListener(InterstitialAdPluginEvents.FailedToShow, () => finish(false))]);
    await mute();
    await AdMob.showInterstitial();
    return await Promise.race([closed, wait(90000).then(() => false)]);
  } catch (error) { console.warn('[AdMob] Interstitial display failed', error); return false; }
  finally {
    await Promise.all(handles.map(h => h.remove().catch(() => {})));
    void prepareInterstitial();
  }
}

function prepareRewarded() {
  return (rewardedLoading ??= (async () => {
    try { const { AdMob } = await load(); await AdMob.prepareRewardVideoAd({ adId: rewardedUnitId() || unitId(), isTesting: TESTING }); rewardedReady = true; }
    catch (error) { rewardedReady = false; console.warn('[AdMob] Rewarded load failed', error); }
    finally { rewardedLoading = undefined; }
    return rewardedReady;
  })());
}

/**
 * An ad the user chose to watch for a coin. 'reward': watched to the end (or a build without ads),
 * 'closed': closed early, no coin; 'none': no ad available right now.
 */
export async function showRewardedAd(): Promise<'reward' | 'closed' | 'none'> {
  if (!Capacitor.isNativePlatform()) { await wait(900); return 'reward'; }
  if (!(await initAds())) return 'none';
  if (PAUSED) return 'reward';
  // The user asked for this ad and sees a spinner, so waiting a little longer is fine here.
  if (!rewardedReady) await Promise.race([prepareRewarded(), wait(8000)]);
  if (!rewardedReady) return 'none';
  let handles: { remove: () => Promise<void> }[] = [];
  try {
    const { AdMob, RewardAdPluginEvents } = await load();
    rewardedReady = false;
    let rewarded = false, finish = () => {};
    const closed = new Promise<void>(resolve => { finish = resolve; });
    handles = await Promise.all([
      AdMob.addListener(RewardAdPluginEvents.Rewarded, () => { rewarded = true; }),
      AdMob.addListener(RewardAdPluginEvents.Dismissed, () => finish()),
      AdMob.addListener(RewardAdPluginEvents.FailedToShow, () => finish()),
    ]);
    await mute();
    // Resolves only when the reward is earned (never when closed early), so it is not awaited.
    AdMob.showRewardVideoAd().then(() => { rewarded = true; }, () => finish());
    await Promise.race([closed, wait(120000)]);
    return rewarded ? 'reward' : 'closed';
  } catch (error) { console.warn('[AdMob] Rewarded display failed', error); return 'none'; }
  finally {
    await Promise.all(handles.map(h => h.remove().catch(() => {})));
    void prepareRewarded();
  }
}

/** True in the native app, where ads can be shown. */
export const adsAvailable = () => Capacitor.isNativePlatform() || (import.meta.env.DEV && location.search.includes('ads'));

/** Lets people change their ad consent later, as the GDPR requires. */
export async function showAdPrivacyOptions() {
  if (!(await initAds())) return false;
  try { const { AdMob } = await load(); await AdMob.showPrivacyOptionsForm(); return true; } catch { return false; }
}
