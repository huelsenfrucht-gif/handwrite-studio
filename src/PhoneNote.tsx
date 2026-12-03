import { Check, Tablet, X } from 'lucide-react';
import { t } from './i18n';

/** iPhone: own handwritings need the large screen and the pen of the iPad. Shown after the first tutorial and whenever one would be made. */
export function PhoneNote({ onClose }: { onClose: () => void }) {
  return <div className="modal-backdrop" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
    <section className="modal phone-note" role="dialog" aria-modal="true" aria-labelledby="phone-note-title">
      <button className="icon-button phone-note-close" aria-label={t('Schließen')} onClick={onClose}><X size={20} /></button>
      <span className="phone-note-icon"><Tablet size={26} /></span>
      <h2 id="phone-note-title">{t('Eigene Handschriften nur auf dem iPad')}</h2>
      <p>{t('Deine persönliche Handschrift richtest du auf dem iPad mit dem Stift ein. Auf dem kleinen iPhone-Bildschirm geht das nicht.')}</p>
      <ul>
        <li><Check size={16} />{t('Auf dem iPhone geht alles andere: Mitschreiben, Dokumente, Arbeitsblätter und Exportieren.')}</li>
        <li><Check size={16} />{t('Geschrieben wird hier mit der Studio-Schrift.')}</li>
        <li><Check size={16} />{t('Schon eine Handschrift auf dem iPad? Dort eine Sicherung speichern und hier laden, dann schreibt auch das iPhone in deiner Schrift.')}</li>
      </ul>
      <button className="button primary" onClick={onClose}>{t('Verstanden')}</button>
    </section>
  </div>;
}
