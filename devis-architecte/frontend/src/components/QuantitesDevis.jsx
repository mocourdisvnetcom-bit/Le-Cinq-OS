import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { formatDH } from '../constants.js';
import { Alerte, Champ } from './ui.jsx';

const fmtQ = (q) => Number(q).toLocaleString('fr-MA', { maximumFractionDigits: 2 });

export default function QuantitesDevis({ plan }) {
  const nav = useNavigate();
  const [niveaux, setNiveaux] = useState(1);
  const [res, setRes] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  // les quantités sont recalculées dès que l'analyse ou le nombre de niveaux change
  useEffect(() => {
    let annule = false;
    api.get(`/plans/${plan.id}/quantites?niveaux=${niveaux}`)
      .then((r) => { if (!annule) { setRes(r); setErr(''); } })
      .catch((e) => !annule && setErr(e.message));
    return () => { annule = true; };
  }, [plan.id, plan.analyse, niveaux]);

  const creer = async () => {
    setBusy(true);
    try { const d = await api.post('/devis', { plan_id: plan.id, niveaux }); nav(`/devis/${d.id}`); }
    catch (e) { setErr(e.message); setBusy(false); }
  };

  let lot = null;
  return (
    <div className="pile" style={{ borderTop: '1px solid var(--border)', paddingTop: '1rem' }}>
      <div className="section-tete">
        <h2>Quantités et estimation</h2>
        <div className="actions">
          <Champ label="Niveaux identiques">
            <input type="number" min="1" max="50" value={niveaux} onChange={(e) => setNiveaux(Math.max(1, Number(e.target.value) || 1))} style={{ width: 90 }} />
          </Champ>
          <button className="btn primary" onClick={creer} disabled={busy || !res} style={{ alignSelf: 'flex-end' }}>{busy ? 'Création…' : 'Créer le devis'}</button>
        </div>
      </div>
      <Alerte>{err}</Alerte>
      {res && (
        <>
          <p className="muted" style={{ fontSize: '.88rem' }}>
            Surface habitable {fmtQ(res.hypotheses.surface_habitable_m2)} m² · plancher {fmtQ(res.hypotheses.surface_plancher_m2)} m² ·
            hauteur {fmtQ(res.hypotheses.hauteur_m)} m · prix de {res.hypotheses.ville_tarif}
          </p>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Désignation</th><th>Calcul</th><th className="num">Quantité</th><th className="num">P.U. HT</th><th className="num">Total HT</th></tr></thead>
              <tbody>
                {res.lignes.flatMap((l) => {
                  const rows = [];
                  if (l.lot !== lot) { lot = l.lot; rows.push(<tr key={`lot-${lot}`}><td colSpan={5} style={{ background: 'var(--surface-2)', fontWeight: 700 }}>{lot}</td></tr>); }
                  rows.push(
                    <tr key={l.code}>
                      <td>{l.designation}</td>
                      <td className="muted" style={{ fontSize: '.82rem' }}>{l.detail}</td>
                      <td className="num">{fmtQ(l.quantite)} {l.unite}</td>
                      <td className="num">{formatDH(l.prix_unitaire)}</td>
                      <td className="num">{formatDH(l.total)}</td>
                    </tr>,
                  );
                  return rows;
                })}
              </tbody>
              <tfoot><tr><td colSpan={4}>Estimation totale HT</td><td className="num">{formatDH(res.total_ht)}</td></tr></tfoot>
            </table>
          </div>
          <p className="muted" style={{ fontSize: '.82rem' }}>Ratios courants et prix indicatifs : tout reste modifiable dans le devis.</p>
        </>
      )}
    </div>
  );
}
