import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { Alerte, Champ } from '../components/ui.jsx';
import { formatDH } from '../constants.js';
import { useDebounce } from '../hooks.js';

const STATUTS = { emise: 'À payer', payee: 'Payée', annulee: 'Annulée' };
const BADGE = { emise: 'en_cours', payee: 'ok', annulee: '' };
export const MODES = { virement: 'Virement', cheque: 'Chèque', especes: 'Espèces', effet: 'Effet', carte: 'Carte' };
const date = (s) => new Date(s).toLocaleDateString('fr-FR');

function StatutFacture({ f }) {
  if (f.en_retard) return <span className="badge erreur">En retard</span>;
  return <span className={`badge ${BADGE[f.statut]}`}>{STATUTS[f.statut]}</span>;
}

export function FacturesPage() {
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [statut, setStatut] = useState('');
  const recherche = useDebounce(q);
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    api.get(`/factures?${new URLSearchParams({ q: recherche, statut })}`).then(setData).catch((e) => setErr(e.message));
  }, [recherche, statut]);

  return (
    <div className="page">
      <div className="page-tete"><h1>Factures</h1></div>
      {data && (
        <div className="stats">
          <div className="stat"><div className="v">{formatDH(data.resume.facture_ttc)}</div><div className="l">Facturé TTC</div></div>
          <div className="stat"><div className="v">{formatDH(data.resume.encaisse)}</div><div className="l">Encaissé</div></div>
          <div className="stat"><div className="v">{formatDH(data.resume.a_encaisser)}</div><div className="l">Reste à encaisser</div></div>
          <div className="stat"><div className="v" style={{ color: data.resume.en_retard ? 'var(--danger)' : undefined }}>{formatDH(data.resume.en_retard)}</div><div className="l">Dont en retard</div></div>
        </div>
      )}
      <div className="barre-outils">
        <input type="search" placeholder="Rechercher (numéro, client, projet…)" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Rechercher une facture" />
        <select value={statut} onChange={(e) => setStatut(e.target.value)} aria-label="Filtrer par statut">
          <option value="">Toutes</option><option value="emise">À payer</option><option value="retard">En retard</option>
          <option value="payee">Payées</option><option value="annulee">Annulées</option>
        </select>
      </div>
      <Alerte>{err}</Alerte>
      <div className="table-wrap">
        <table>
          <thead><tr><th>N°</th><th>Date</th><th>Client</th><th>Projet</th><th>Échéance</th><th>Statut</th><th className="num">Total TTC</th><th className="num">Reste</th></tr></thead>
          <tbody>
            {data?.factures.map((f) => (
              <tr key={f.id} className="cliquable" onClick={() => nav(`/factures/${f.id}`)}>
                <td><strong>{f.numero}</strong></td>
                <td>{date(f.date_facture)}</td>
                <td>{f.client_nom}</td>
                <td>{f.projet_nom}</td>
                <td>{date(f.date_echeance)}</td>
                <td><StatutFacture f={f} /></td>
                <td className="num">{formatDH(f.total_ttc)}</td>
                <td className="num">{formatDH(f.reste)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {data?.factures.length === 0 && <div className="vide">Aucune facture. Une facture se crée depuis un devis accepté.</div>}
      </div>
    </div>
  );
}

export function FactureDetail() {
  const { id } = useParams();
  const [f, setF] = useState(null);
  const [p, setP] = useState({ montant: '', mode: 'virement', reference: '', date_paiement: new Date().toISOString().slice(0, 10) });
  const [msg, setMsg] = useState({ ok: '', err: '' });

  const charger = useCallback(() => api.get(`/factures/${id}`).then((x) => { setF(x); setP((v) => ({ ...v, montant: x.reste || '' })); }).catch((e) => setMsg({ ok: '', err: e.message })), [id]);
  useEffect(() => { charger(); }, [charger]);
  if (!f) return msg.err ? <Alerte>{msg.err}</Alerte> : <p className="muted">Chargement…</p>;

  const action = async (fn, ok) => {
    try { const x = await fn(); setF(x); setP((v) => ({ ...v, montant: x.reste || '', reference: '' })); setMsg({ ok, err: '' }); }
    catch (e) { setMsg({ ok: '', err: e.message }); }
  };
  const pdf = async () => {
    try {
      const b = await api.blob(`/factures/${id}/pdf`); const url = URL.createObjectURL(b);
      const a = document.createElement('a'); a.href = url; a.download = `${f.numero}.pdf`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (e) { setMsg({ ok: '', err: e.message }); }
  };

  return (
    <div className="page">
      <div className="fil"><Link to="/factures">Factures</Link> / {f.numero}</div>
      <div className="page-tete">
        <div>
          <h1>Facture {f.numero} <StatutFacture f={f} /></h1>
          <p className="muted" style={{ margin: '.25rem 0 0' }}>
            {f.client_nom} · <Link to={`/projets/${f.projet_id}`}>{f.projet_nom}</Link> · devis <Link to={`/devis/${f.devis_id}`}>{f.devis_numero}</Link>
            {' '}· émise le {date(f.date_facture)} · échéance {date(f.date_echeance)}
          </p>
        </div>
        <div className="actions">
          <button className="btn" onClick={pdf}>Télécharger le PDF</button>
          {f.statut !== 'annulee' && (
            <button className="btn ghost danger" onClick={() => window.confirm(`Annuler la facture ${f.numero} ? Elle restera dans la liste, marquée annulée.`) && action(() => api.post(`/factures/${id}/annuler`), 'Facture annulée')}>
              Annuler la facture
            </button>
          )}
        </div>
      </div>
      <Alerte>{msg.err}</Alerte>
      <Alerte type="ok">{msg.ok}</Alerte>

      <div className="stats">
        <div className="stat"><div className="v">{formatDH(f.total_ttc)}</div><div className="l">Total TTC ({formatDH(f.total_ht)} HT)</div></div>
        <div className="stat"><div className="v">{formatDH(f.total_paye)}</div><div className="l">Encaissé</div></div>
        <div className="stat"><div className="v">{formatDH(f.reste)}</div><div className="l">Reste à payer</div></div>
      </div>

      <div className="table-wrap">
        <table>
          <thead><tr><th>Désignation</th><th>Unité</th><th className="num">Quantité</th><th className="num">P.U. HT</th><th className="num">Total HT</th></tr></thead>
          <tbody>
            {f.lignes.map((l) => (
              <tr key={l.id}><td>{l.designation}</td><td>{l.unite}</td><td className="num">{l.quantite}</td><td className="num">{formatDH(l.prix_unitaire)}</td><td className="num">{formatDH(l.total)}</td></tr>
            ))}
          </tbody>
          <tfoot>
            <tr><td colSpan={4}>Total HT</td><td className="num">{formatDH(f.total_ht)}</td></tr>
            <tr><td colSpan={4}>TVA {f.taux_tva} %</td><td className="num">{formatDH(f.total_tva)}</td></tr>
            <tr><td colSpan={4}>Total TTC</td><td className="num">{formatDH(f.total_ttc)}</td></tr>
          </tfoot>
        </table>
      </div>

      <div className="carte pile">
        <h2>Paiements</h2>
        {f.paiements.length === 0 && <p className="muted">Aucun paiement enregistré.</p>}
        {f.paiements.length > 0 && (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Date</th><th>Mode</th><th>Référence</th><th className="num">Montant</th><th /></tr></thead>
              <tbody>
                {f.paiements.map((x) => (
                  <tr key={x.id}>
                    <td>{date(x.date_paiement)}</td><td>{MODES[x.mode]}</td><td>{x.reference || '—'}</td><td className="num">{formatDH(x.montant)}</td>
                    <td className="actions-cell"><button className="btn ghost small danger" onClick={() => window.confirm('Supprimer ce paiement ?') && action(() => api.del(`/factures/${id}/paiements/${x.id}`), 'Paiement supprimé')}>✕</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {f.statut === 'emise' && (
          <form className="pile" onSubmit={(e) => { e.preventDefault(); action(() => api.post(`/factures/${id}/paiements`, { ...p, montant: Number(p.montant) }), 'Paiement enregistré'); }}>
            <div className="ligne-2" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
              <Champ label="Montant (DH)"><input type="number" min="0.01" step="0.01" required value={p.montant} onChange={(e) => setP({ ...p, montant: e.target.value })} /></Champ>
              <Champ label="Mode">
                <select value={p.mode} onChange={(e) => setP({ ...p, mode: e.target.value })}>
                  {Object.entries(MODES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </Champ>
              <Champ label="Date"><input type="date" required value={p.date_paiement} onChange={(e) => setP({ ...p, date_paiement: e.target.value })} /></Champ>
              <Champ label="Référence (n° chèque…)"><input value={p.reference} onChange={(e) => setP({ ...p, reference: e.target.value })} /></Champ>
            </div>
            <button className="btn primary">Enregistrer le paiement</button>
          </form>
        )}
      </div>
    </div>
  );
}
