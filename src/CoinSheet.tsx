import { useEffect, useState } from 'react';
import { Coins, Loader2, Play, ShieldCheck, Sparkles, X } from 'lucide-react';
import { addCoin, openCoins, useCoins } from './coins';
import { showRewardedAd } from './nativeAds';
import { Mascot } from './Mascot';
import { t } from './i18n';

/** A coin: sun yellow with a fine ring and an „H“, like a stamped token. */
export function CoinIcon({ size = 20, empty = false }: { size?: number; empty?: boolean }) {
  return <svg className={`hs-coin ${empty ? 'empty' : ''}`} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="10.5" />
    <circle cx="12" cy="12" r="7" className="ring" />
    {!empty && <path d="M9.4 8.6v6.8M14.6 8.6v6.8M9.4 12h5.2" className="mark" />}
  </svg>;
}

const coinsLabel = (n: number) => n === 1 ? t('1 Münze') : t('{n} Münzen', { n });

/** The coin counter in the sidebar (and as a small pill when the sidebar is folded in). */
export function CoinButton({ compact }: { compact?: boolean }) {
  const { count, enabled } = useCoins();
  if (!enabled) return null;
  return compact
    ? <button className={`hs-coin-pill ${count === 0 ? 'empty' : ''}`} aria-label={t('{n} Münzen – Münzen sammeln', { n: count })} onClick={openCoins}><CoinIcon size={20} /><strong>{count}</strong></button>
    : <button className="gn-coins" onClick={openCoins}><CoinIcon size={20} /><span>{t('Münzen')}</span><strong>{count}</strong></button>;
}

/** The coin account on the start page: always in sight, one tap to top up. */
export function CoinWallet() {
  const { count, enabled } = useCoins();
  if (!enabled) return null;
  return <button className={`hs-wallet ${count === 0 ? 'empty' : ''}`} data-tour="coins" onClick={openCoins}>
    <span className="hs-wallet-stack" aria-hidden="true"><CoinIcon size={34} /></span>
    <span className="hs-wallet-text"><strong>{coinsLabel(count)}</strong><small>{t('1 Münze = 1 Werbung weniger')}</small></span>
    <span className="hs-wallet-cta"><Play size={15} /><span className="hs-wallet-label">{t('Aufladen')}</span><em>+1</em></span>
  </button>;
}

/** Shows the coin sheet wherever someone calls openCoins() (sidebar, start page, messages). */
export function CoinHost() {
  const [open, setOpen] = useState(false);
  useEffect(() => { const on = () => setOpen(true); window.addEventListener('hs-coins-open', on); return () => window.removeEventListener('hs-coins-open', on); }, []);
  return open ? <CoinSheet onClose={() => setOpen(false)} /> : null;
}

/** Top up the account: watch an ad by choice, get one coin. One coin later replaces one ad. */
export function CoinSheet({ onClose }: { onClose: () => void }) {
  const { count, stats } = useCoins();
  const [busy, setBusy] = useState(false), [note, setNote] = useState(''), [win, setWin] = useState(0);
  useEffect(() => { const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onClose(); }; window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key); });
  const watch = async () => {
    if (busy) return;
    setBusy(true); setNote('');
    try {
      const result = await showRewardedAd();
      if (result === 'reward') { const n = addCoin(); setWin(Date.now()); setNote(t('+1 Münze. Du hast jetzt {n}.', { n })); }
      else if (result === 'closed') setNote(t('Die Werbung wurde zu früh geschlossen, deshalb gibt es keine Münze.'));
      else setNote(t('Gerade gibt es keine Werbung. Versuch es gleich noch einmal.'));
    } finally { setBusy(false); }
  };
  return <div className="modal-backdrop" onClick={e => { if (e.target === e.currentTarget && !busy) onClose(); }}>
    <section className="modal coin-sheet" role="dialog" aria-modal="true" aria-labelledby="coin-title">
      <button className="icon-button coin-close" aria-label={t('Schließen')} onClick={onClose} disabled={busy}><X size={20} /></button>
      <div className="coin-hero">
        <Mascot key={win} mood={win ? 'cheer' : busy ? 'think' : 'happy'} size={92} className={win ? 'jump' : ''} />
        <span className="coin-eyebrow">{t('Dein Münzkonto')}</span>
        <h2 id="coin-title"><CoinIcon size={44} /><span key={win} className={`coin-count ${win ? 'bump' : ''}`}>{count}</span></h2>
        {win > 0 && <span key={`f${win}`} className="coin-fly" aria-hidden="true">+1</span>}
        <div className="coin-stats">
          <span><Coins size={15} />{t('{n} gesammelt', { n: stats.total })}</span>
          <span><ShieldCheck size={15} />{stats.spent === 1 ? t('1 Werbung gespart') : t('{n} Werbungen gespart', { n: stats.spent })}</span>
        </div>
      </div>
      <div className="coin-body">
        <button className="button primary coin-watch" onClick={watch} disabled={busy}>
          {busy ? <><Loader2 size={18} className="spin" />{t('Werbung wird geladen …')}</> : <><Play size={18} />{t('Werbung ansehen')}<em>+1</em></>}
        </button>
        <p className="coin-note" aria-live="polite">{note || t('Die Werbung startet ohne Ton. Du kannst so viele Münzen sammeln, wie du möchtest.')}</p>
        <ol className="coin-steps">
          <li><span><Play size={18} /></span>{t('Werbung freiwillig ansehen')}</li>
          <li><span><CoinIcon size={20} /></span>{t('Münze kommt auf dein Konto')}</li>
          <li><span><Sparkles size={18} /></span>{t('Später ersetzt sie eine Werbung, zum Beispiel in der Schule')}</li>
        </ol>
      </div>
    </section>
  </div>;
}
