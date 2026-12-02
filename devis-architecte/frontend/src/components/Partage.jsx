import { useState } from 'react';

/** Numéro marocain → format international pour WhatsApp (06… → 2126…). */
export function numeroWhatsApp(tel) {
  if (!tel) return '';
  let n = String(tel).replace(/[^\d+]/g, '');
  if (n.startsWith('+')) n = n.slice(1);
  else if (n.startsWith('00')) n = n.slice(2);
  else if (n.startsWith('0')) n = `212${n.slice(1)}`;
  return n;
}

/** Message prêt à envoyer : copier, WhatsApp, email. */
export function Partage({ message, telephone, email, sujet }) {
  const [copie, setCopie] = useState(false);
  const m = encodeURIComponent(message);
  return (
    <div className="pile">
      <textarea readOnly value={message} rows={7} aria-label="Message" onFocus={(e) => e.target.select()} />
      <div className="actions">
        <button className="btn small primary" onClick={async () => { try { await navigator.clipboard.writeText(message); setCopie(true); } catch { /* sélection manuelle */ } }}>
          {copie ? 'Copié ✓' : 'Copier le message'}
        </button>
        <a className="btn small" href={`https://wa.me/${numeroWhatsApp(telephone)}?text=${m}`} target="_blank" rel="noreferrer">WhatsApp{telephone ? ` (${telephone})` : ''}</a>
        <a className="btn small" href={`mailto:${email || ''}?subject=${encodeURIComponent(sujet)}&body=${m}`}>Email{email ? ` (${email})` : ''}</a>
      </div>
    </div>
  );
}
