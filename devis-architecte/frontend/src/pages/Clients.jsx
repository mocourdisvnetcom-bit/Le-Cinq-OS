import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { Alerte, Champ, Modale } from '../components/ui.jsx';
import { VILLES } from '../constants.js';
import { useDebounce } from '../hooks.js';

const VIDE = { nom: '', telephone: '', email: '', ville: '', adresse: '', cin_ice: '', notes: '' };

export function ClientForm({ initial, onSaved, onCancel }) {
  const [f, setF] = useState({ ...VIDE, ...initial });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    const body = Object.fromEntries(Object.keys(VIDE).map((k) => [k, f[k] ?? '']));
    try { onSaved(initial?.id ? await api.put(`/clients/${initial.id}`, body) : await api.post('/clients', body)); }
    catch (ex) { setErr(ex.message); } finally { setBusy(false); }
  };
  return (
    <form className="pile" onSubmit={submit}>
      <Champ label="Nom / raison sociale *"><input required autoFocus value={f.nom} onChange={set('nom')} /></Champ>
      <div className="ligne-2">
        <Champ label="Téléphone"><input value={f.telephone || ''} onChange={set('telephone')} placeholder="06 …" /></Champ>
        <Champ label="Email"><input type="email" value={f.email || ''} onChange={set('email')} /></Champ>
      </div>
      <div className="ligne-2">
        <Champ label="Ville">
          <input list="villes" value={f.ville || ''} onChange={set('ville')} />
        </Champ>
        <Champ label="CIN / ICE"><input value={f.cin_ice || ''} onChange={set('cin_ice')} /></Champ>
      </div>
      <Champ label="Adresse"><input value={f.adresse || ''} onChange={set('adresse')} /></Champ>
      <Champ label="Notes"><textarea value={f.notes || ''} onChange={set('notes')} /></Champ>
      <datalist id="villes">{VILLES.map((v) => <option key={v} value={v} />)}</datalist>
      <Alerte>{err}</Alerte>
      <div className="actions">
        <button className="btn primary" disabled={busy}>{initial?.id ? 'Enregistrer' : 'Ajouter le client'}</button>
        <button type="button" className="btn ghost" onClick={onCancel}>Annuler</button>
      </div>
    </form>
  );
}

export default function Clients() {
  const [q, setQ] = useState('');
  const recherche = useDebounce(q);
  const [clients, setClients] = useState(null);
  const [edition, setEdition] = useState(null); // null | {} | client
  const [err, setErr] = useState('');

  const charger = useCallback(() => {
    api.get(`/clients?q=${encodeURIComponent(recherche)}`).then(setClients).catch((e) => setErr(e.message));
  }, [recherche]);
  useEffect(charger, [charger]);

  const supprimer = async (c) => {
    if (!window.confirm(`Supprimer le client « ${c.nom} » ?`)) return;
    try { await api.del(`/clients/${c.id}`); setErr(''); charger(); } catch (ex) { setErr(ex.message); }
  };

  return (
    <div className="page">
      <div className="page-tete">
        <h1>Clients</h1>
        <button className="btn primary" onClick={() => setEdition({})}>+ Nouveau client</button>
      </div>
      <div className="barre-outils">
        <input type="search" placeholder="Rechercher (nom, téléphone, email, ville…)" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Rechercher un client" />
        {clients && <span className="muted">{clients.length} client(s)</span>}
      </div>
      <Alerte>{err}</Alerte>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Nom</th><th>Téléphone</th><th>Email</th><th>Ville</th><th className="num">Projets</th><th /></tr></thead>
          <tbody>
            {clients?.map((c) => (
              <tr key={c.id}>
                <td><strong>{c.nom}</strong></td>
                <td>{c.telephone || '—'}</td>
                <td>{c.email || '—'}</td>
                <td>{c.ville || '—'}</td>
                <td className="num">{c.nb_projets}</td>
                <td className="actions-cell">
                  <button className="btn ghost small" onClick={() => setEdition(c)}>Modifier</button>
                  <button className="btn ghost small danger" onClick={() => supprimer(c)}>Supprimer</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {clients?.length === 0 && <div className="vide">{recherche ? 'Aucun client ne correspond à la recherche.' : 'Aucun client pour l’instant.'}</div>}
      </div>
      {edition && (
        <Modale titre={edition.id ? 'Modifier le client' : 'Nouveau client'} onClose={() => setEdition(null)}>
          <ClientForm initial={edition} onCancel={() => setEdition(null)} onSaved={() => { setEdition(null); charger(); }} />
        </Modale>
      )}
    </div>
  );
}
