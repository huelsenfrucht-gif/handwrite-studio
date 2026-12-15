import { useEffect, useRef, useState } from 'react';
import { Coins, Loader2, Play, ShieldCheck, Sparkles, X } from 'lucide-react';
import { addCoin, COIN_PACKS, openCoins, useCoins } from './coins';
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

/** Top up the account in the coin shop: pick a pack, the ads run one after another, every ad adds a coin at once
 *  and a finished pack adds its bonus. Closing an ad early stops the pack: coins earned so far stay. */
export function CoinSheet({ onClose }: { onClose: () => void }) {
  const { count, stats } = useCoins();
  const [pack, setPack] = useState(1), [busy, setBusy] = useState(false), [note, setNote] = useState(''), [win, setWin] = useState(0), [gain, setGain] = useState(1);
  const [run, setRun] = useState<{ done: number; ads: number } | null>(null);
  const stop = useRef(false);
  useEffect(() => { const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onClose(); }; window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key); });
  const chosen = COIN_PACKS[pack];
  const watch = async () => {
    if (busy) return;
    const { ads, coins } = chosen;
    setBusy(true); setNote(''); stop.current = false;
    let done = 0;
    try {
      while (done < ads) {
        setRun({ done, ads });
        const result = await showRewardedAd();
        if (result !== 'reward') {
          if (result === 'closed') setNote(done ? t('Werbung zu früh geschlossen. Du behältst {n} Münzen, der Bonus fällt weg.', { n: done }) : t('Die Werbung wurde zu früh geschlossen, deshalb gibt es keine Münze.'));
          else setNote(done ? t('Gerade gibt es keine weitere Werbung. Du behältst {n} Münzen.', { n: done }) : t('Gerade gibt es keine Werbung. Versuch es gleich noch einmal.'));
          return;
        }
        done++;
        const n = addCoin(1); setGain(1); setWin(Date.now());
        if (done === ads) {
          const bonus = coins - ads, total = bonus > 0 ? addCoin(bonus) : n;
          // The last ad shows its own coin plus the bonus, so the numbers add up to the pack (e.g. +1, +1, +3 = 5).
          if (bonus > 0) setGain(1 + bonus);
          setNote(ads === 1 ? t('+1 Münze. Du hast jetzt {n}.', { n: total }) : t('Paket geschafft: {a} Münzen für die Werbungen + {b} Bonus = {c}. Du hast jetzt {n}.', { a: ads, b: bonus, c: coins, n: total }));
          return;
        }
        // The next ad starts right after the X (an ad must never be closed by the app itself: AdMob rules);
        // „Aufhören“ keeps the coins earned so far.
        setRun({ done, ads });
        await new Promise(r => setTimeout(r, 250));
        if (stop.current) { setNote(t('Angehalten. Du behältst {n} Münzen, der Bonus fällt weg.', { n: done })); return; }
      }
    } finally { setBusy(false); setRun(null); }
  };
  return <div className="modal-backdrop" onClick={e => { if (e.target === e.currentTarget && !busy) onClose(); }}>
    <section className="modal coin-sheet" role="dialog" aria-modal="true" aria-labelledby="coin-title">
      <button className="icon-button coin-close" aria-label={t('Schließen')} onClick={onClose} disabled={busy}><X size={20} /></button>
      <div className="coin-hero">
        <Mascot key={win} mood={win ? 'cheer' : busy ? 'think' : 'happy'} size={92} className={win ? 'jump' : ''} />
        <span className="coin-eyebrow">{t('Dein Münzkonto')}</span>
        <h2 id="coin-title"><CoinIcon size={44} /><span key={win} className={`coin-count ${win ? 'bump' : ''}`}>{count}</span></h2>
        {win > 0 && <span key={`f${win}`} className="coin-fly" aria-hidden="true">+{gain}</span>}
        <div className="coin-stats">
          <span><Coins size={15} />{t('{n} gesammelt', { n: stats.total })}</span>
          <span><ShieldCheck size={15} />{stats.spent === 1 ? t('1 Werbung gespart') : t('{n} Werbungen gespart', { n: stats.spent })}</span>
        </div>
      </div>
      <div className="coin-body">
        <div className="coin-packs" role="radiogroup" aria-label={t('Münzpaket wählen')}>
          {COIN_PACKS.map((p, i) => <button key={p.ads} role="radio" aria-checked={pack === i} className={`coin-pack ${pack === i ? 'on' : ''}`} disabled={busy} onClick={() => setPack(i)}>
            {p.coins > p.ads && <em className="coin-pack-bonus">{t('+{n} gratis', { n: p.coins - p.ads })}</em>}
            <span className="coin-pack-coins"><CoinIcon size={22} /><strong>{p.coins}</strong></span>
            <span className="coin-pack-ads">{p.ads === 1 ? t('1 Werbung') : t('{n} Werbungen', { n: p.ads })}</span>
          </button>)}
        </div>
        {run && run.ads > 1
          ? <div className="coin-run" aria-live="polite">
              <div className="coin-run-dots">{Array.from({ length: run.ads }, (_, i) => <i key={i} className={i < run.done ? 'done' : i === run.done ? 'now' : ''} />)}</div>
              <span>{t('Werbung {i} von {n}', { i: Math.min(run.done + 1, run.ads), n: run.ads })}</span>
              {run.done > 0 && <button className="text-button" onClick={() => { stop.current = true; }}>{t('Aufhören')}</button>}
            </div>
          : <button className="button primary coin-watch" onClick={watch} disabled={busy}>
              {busy ? <><Loader2 size={18} className="spin" />{t('Werbung wird geladen …')}</> : <><Play size={18} />{chosen.ads === 1 ? t('Werbung ansehen') : t('{n} Werbungen ansehen', { n: chosen.ads })}<em>+{chosen.coins}</em></>}
            </button>}
        <p className="coin-note" aria-live="polite">{note || (chosen.ads > 1 ? t('Die Werbungen laufen nacheinander, ohne Ton. Jede bringt sofort 1 Münze, der Bonus kommt am Ende.') : t('Die Werbung startet ohne Ton. Du kannst so viele Münzen sammeln, wie du möchtest.'))}</p>
        <ol className="coin-steps">
          <li><span><Play size={18} /></span>{t('Werbung freiwillig ansehen')}</li>
          <li><span><CoinIcon size={20} /></span>{t('Münze kommt auf dein Konto')}</li>
          <li><span><Sparkles size={18} /></span>{t('Später ersetzt sie eine Werbung, zum Beispiel in der Schule')}</li>
        </ol>
      </div>
    </section>
  </div>;
}
