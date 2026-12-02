import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { Alerte, Champ } from '../components/ui.jsx';
import { formatDH } from '../constants.js';

export const STATUTS_DEVIS = { brouillon: 'Brouillon', envoye: 'Envoyé', accepte: 'Accepté', refuse: 'Refusé' };
const BADGE = { brouillon: '', envoye: 'en_cours', accepte: 'ok', refuse: 'erreur' };
const r2 = (n) => Math.round(n * 100) / 100;

export function ListeDevis({ projetId }) {
  const nav = useNavigate();
  const [devis, setDevis] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => { api.get(`/devis${projetId ? `?projet_id=${projetId}` : ''}`).then(setDevis).catch((e) => setErr(e.message)); }, [projetId]);
  if (err) return <Alerte>{err}</Alerte>;
  if (!devis) return null;
  if (!devis.length) return <div className="vide">{projetId ? 'Aucun devis : analysez un plan puis cliquez sur « Créer le devis ».' : 'Aucun devis pour l’instant.'}</div>;
  return (
    <div className="table-wrap">
      <table>
        <thead><tr><th>N°</th><th>Date</th>{!projetId && <th>Projet</th>}<th>Client</th><th>Statut</th><th className="num">Total TTC</th></tr></thead>
        <tbody>
          {devis.map((d) => (
            <tr key={d.id} className="cliquable" onClick={() => nav(`/devis/${d.id}`)}>
              <td><strong>{d.numero}</strong></td>
              <td>{new Date(d.date_devis).toLocaleDateString('fr-MA')}</td>
              {!projetId && <td>{d.projet_nom}</td>}
              <td>{d.client_nom}</td>
              <td><span className={`badge ${BADGE[d.statut]}`}>{STATUTS_DEVIS[d.statut]}</span></td>
              <td className="num">{formatDH(d.total_ttc)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function DevisListePage() {
  return (
    <div className="page">
      <div className="page-tete"><h1>Devis</h1></div>
      <ListeDevis />
    </div>
  );
}

export function DevisDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const [d, setD] = useState(null);
  const [f, setF] = useState(null);
  const [modifie, setModifie] = useState(false);
  const [msg, setMsg] = useState({ ok: '', err: '' });
  const [busy, setBusy] = useState(false);

  const charger = useCallback(() => api.get(`/devis/${id}`).then((x) => { setD(x); setF(structuredClone(x)); setModifie(false); }).catch((e) => setMsg({ ok: '', err: e.message })), [id]);
  useEffect(() => { charger(); }, [charger]);

  if (!f) return msg.err ? <Alerte>{msg.err}</Alerte> : <p className="muted">Chargement…</p>;

  const maj = (fn) => { setF((x) => { const c = structuredClone(x); fn(c); return c; }); setModifie(true); setMsg({ ok: '', err: '' }); };
  const setLigne = (i, k, v) => maj((c) => { c.lignes[i][k] = v; });
  const ht = r2(f.lignes.reduce((s, l) => s + (Number(l.quantite) || 0) * (Number(l.prix_unitaire) || 0), 0));
  const tva = r2((ht * (Number(f.taux_tva) || 0)) / 100);

  const enregistrer = async () => {
    setBusy(true);
    try {
      const x = await api.put(`/devis/${id}`, { lignes: f.lignes, taux_tva: Number(f.taux_tva), statut: f.statut, notes: f.notes, validite_jours: Number(f.validite_jours) });
      setD(x); setF(structuredClone(x)); setModifie(false); setMsg({ ok: 'Devis enregistré', err: '' });
    } catch (e) { setMsg({ ok: '', err: e.message }); } finally { setBusy(false); }
  };
  const pdf = async () => {
    try {
      const b = await api.blob(`/devis/${id}/pdf`);
      const url = URL.createObjectURL(b);
      const a = document.createElement('a'); a.href = url; a.download = `${d.numero}.pdf`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (e) { setMsg({ ok: '', err: e.message }); }
  };
  const supprimer = async () => {
    if (!window.confirm(`Supprimer le devis ${d.numero} ?`)) return;
    try { await api.del(`/devis/${id}`); nav(`/projets/${d.projet_id}`); } catch (e) { setMsg({ ok: '', err: e.message }); }
  };

  return (
    <div className="page">
      <div className="fil"><Link to="/projets">Projets</Link> / <Link to={`/projets/${d.projet_id}`}>{d.projet_nom}</Link> / {d.numero}</div>
      <div className="page-tete">
        <div>
          <h1>Devis {d.numero}</h1>
          <p className="muted" style={{ margin: '.25rem 0 0' }}>{d.client_nom} · {d.projet_nom} · {new Date(d.date_devis).toLocaleDateString('fr-MA')}</p>
        </div>
        <div className="actions">
          <button className="btn" onClick={pdf} disabled={modifie} title={modifie ? 'Enregistrez d’abord' : ''}>Télécharger le PDF</button>
          <button className="btn primary" onClick={enregistrer} disabled={!modifie || busy}>{busy ? 'Enregistrement…' : 'Enregistrer'}</button>
          <button className="btn ghost danger" onClick={supprimer}>Supprimer</button>
        </div>
      </div>
      <Alerte>{msg.err}</Alerte>
      <Alerte type="ok">{msg.ok}</Alerte>

      <div className="carte">
        <div className="ligne-2" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
          <Champ label="Statut">
            <select value={f.statut} onChange={(e) => maj((c) => { c.statut = e.target.value; })}>
              {Object.entries(STATUTS_DEVIS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Champ>
          <Champ label="TVA (%)"><input type="number" min="0" max="100" step="any" value={f.taux_tva} onChange={(e) => maj((c) => { c.taux_tva = e.target.value; })} /></Champ>
          <Champ label="Validité (jours)"><input type="number" min="1" value={f.validite_jours} onChange={(e) => maj((c) => { c.validite_jours = e.target.value; })} /></Champ>
        </div>
      </div>

      <div className="table-wrap">
        <table>
          <thead><tr><th>Lot</th><th>Désignation</th><th>Unité</th><th className="num">Quantité</th><th className="num">P.U. HT (DH)</th><th className="num">Total HT</th><th /></tr></thead>
          <tbody>
            {f.lignes.map((l, i) => (
              <tr key={i}>
                <td><input value={l.lot || ''} onChange={(e) => setLigne(i, 'lot', e.target.value)} aria-label={`Lot ligne ${i + 1}`} style={{ maxWidth: 130 }} /></td>
                <td><input value={l.designation} onChange={(e) => setLigne(i, 'designation', e.target.value)} aria-label={`Désignation ligne ${i + 1}`} style={{ minWidth: 240 }} /></td>
                <td><input value={l.unite} onChange={(e) => setLigne(i, 'unite', e.target.value)} aria-label={`Unité ligne ${i + 1}`} style={{ maxWidth: 70 }} /></td>
                <td className="num"><input type="number" min="0" step="any" value={l.quantite} onChange={(e) => setLigne(i, 'quantite', e.target.value)} aria-label={`Quantité ligne ${i + 1}`} style={{ maxWidth: 100, textAlign: 'right' }} /></td>
                <td className="num"><input type="number" min="0" step="any" value={l.prix_unitaire} onChange={(e) => setLigne(i, 'prix_unitaire', e.target.value)} aria-label={`Prix ligne ${i + 1}`} style={{ maxWidth: 110, textAlign: 'right' }} /></td>
                <td className="num">{formatDH((Number(l.quantite) || 0) * (Number(l.prix_unitaire) || 0))}</td>
                <td className="actions-cell"><button className="btn ghost small danger" onClick={() => maj((c) => c.lignes.splice(i, 1))} aria-label={`Supprimer ligne ${i + 1}`}>✕</button></td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr><td colSpan={5}>Total HT</td><td className="num">{formatDH(ht)}</td><td /></tr>
            <tr><td colSpan={5}>TVA {f.taux_tva} %</td><td className="num">{formatDH(tva)}</td><td /></tr>
            <tr><td colSpan={5}>Total TTC</td><td className="num">{formatDH(ht + tva)}</td><td /></tr>
          </tfoot>
        </table>
      </div>
      <div><button className="btn small" onClick={() => maj((c) => c.lignes.push({ lot: 'Divers', designation: 'Nouvelle ligne', unite: 'u', quantite: 1, prix_unitaire: 0 }))}>+ Ajouter une ligne</button></div>
      <div className="carte"><Champ label="Notes (imprimées sur le devis)"><textarea value={f.notes || ''} onChange={(e) => maj((c) => { c.notes = e.target.value; })} /></Champ></div>
    </div>
  );
}
