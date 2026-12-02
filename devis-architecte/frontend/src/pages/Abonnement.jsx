import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Alerte } from '../components/ui.jsx';
import { formatDH } from '../constants.js';

const date = (s) => (s ? new Date(s).toLocaleDateString('fr-FR') : '—');

export default function Abonnement() {
  const { user } = useAuth();
  const [s, setS] = useState(null);
  const [msg, setMsg] = useState({ ok: '', err: '' });
  const [busy, setBusy] = useState(null);

  useEffect(() => { api.get('/abonnement').then(setS).catch((e) => setMsg({ ok: '', err: e.message })); }, []);
  if (!s) return msg.err ? <Alerte>{msg.err}</Alerte> : <p className="muted">Chargement…</p>;

  const choisir = async (code) => {
    if (!window.confirm(`Passer à la formule ${s.formules[code].nom} (${formatDH(s.formules[code].prix_mensuel)} HT / mois) ?`)) return;
    setBusy(code);
    try { setS(await api.post('/abonnement', { formule: code })); setMsg({ ok: `Formule ${s.formules[code].nom} activée.`, err: '' }); }
    catch (e) { setMsg({ ok: '', err: e.message }); } finally { setBusy(null); }
  };

  const ab = s.abonnement;
  const pct = s.analyses_max ? Math.min(100, Math.round((s.analyses_utilisees / s.analyses_max) * 100)) : 0;

  return (
    <div className="page">
      <div className="page-tete"><h1>Abonnement</h1></div>
      <Alerte>{msg.err}</Alerte>
      <Alerte type="ok">{msg.ok}</Alerte>

      {ab && (
        <div className="carte pile">
          <div className="section-tete">
            <h2>Formule actuelle : {ab.nom}</h2>
            <span className={`badge ${s.expire ? 'erreur' : 'ok'}`}>{s.expire ? 'Expiré' : 'Actif'}</span>
          </div>
          <p className="muted">Du {date(ab.date_debut)} au {date(ab.date_fin)}{ab.prix_mensuel > 0 && ` · ${formatDH(ab.prix_mensuel)} HT / mois`}</p>
          <div>
            <div className="actions" style={{ justifyContent: 'space-between' }}>
              <span>Analyses de plans utilisées</span>
              <strong>{s.analyses_utilisees} / {s.analyses_max ?? 'illimité'}</strong>
            </div>
            {s.analyses_max != null && (
              <div className="jauge" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                <div style={{ width: `${pct}%`, background: pct >= 90 ? 'var(--danger)' : 'var(--accent)' }} />
              </div>
            )}
          </div>
        </div>
      )}

      <div className="formules">
        {Object.entries(s.formules).filter(([code]) => code !== 'essai').map(([code, f]) => {
          const actuelle = ab?.formule === code && !s.expire;
          return (
            <div key={code} className={`carte pile formule ${actuelle ? 'actuelle' : ''}`}>
              <h2>{f.nom}</h2>
              <div className="prix">{formatDH(f.prix_mensuel)} <small>HT / mois</small></div>
              <p className="muted">{f.description}</p>
              <ul>
                <li>{f.analyses == null ? 'Analyses IA illimitées' : `${f.analyses} analyses IA par mois`}</li>
                <li>{f.places == null ? 'Utilisateurs illimités' : f.places === 1 ? '1 utilisateur' : `Jusqu’à ${f.places} utilisateurs`}</li>
                <li>Devis illimités et export PDF</li>
                <li>Prix des matériaux personnalisables</li>
              </ul>
              {actuelle
                ? <button className="btn" disabled>Formule actuelle</button>
                : <button className="btn primary" onClick={() => choisir(code)} disabled={!!busy || user.role !== 'admin'}>{busy === code ? 'Activation…' : 'Choisir'}</button>}
            </div>
          );
        })}
      </div>
      <p className="muted" style={{ fontSize: '.85rem' }}>
        Le paiement en ligne n’est pas encore branché : la formule est activée immédiatement et la facturation se fait à part.
      </p>
    </div>
  );
}
