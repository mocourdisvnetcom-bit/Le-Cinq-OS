import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { Alerte, Champ, Modale } from '../components/ui.jsx';
import { TYPES_CONSTRUCTION, VILLES } from '../constants.js';
import { useDebounce } from '../hooks.js';
import { ClientForm } from './Clients.jsx';

export function ProjetForm({ initial, onSaved, onCancel }) {
  const [f, setF] = useState({ nom: '', client_id: '', ville: '', type_construction: 'villa', adresse: '', surface_terrain: '', description: '', statut: 'en_cours', ...initial });
  const [clients, setClients] = useState([]);
  const [nouveauClient, setNouveauClient] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.get('/clients').then(setClients).catch((e) => setErr(e.message)); }, []);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    const body = {
      nom: f.nom, client_id: f.client_id, ville: f.ville, type_construction: f.type_construction,
      adresse: f.adresse || '', surface_terrain: f.surface_terrain ?? '', description: f.description || '', statut: f.statut,
    };
    try { onSaved(initial?.id ? await api.put(`/projets/${initial.id}`, body) : await api.post('/projets', body)); }
    catch (ex) { setErr(ex.message); } finally { setBusy(false); }
  };

  if (nouveauClient) {
    return (
      <div className="pile">
        <h2>Nouveau client</h2>
        <ClientForm
          onCancel={() => setNouveauClient(false)}
          onSaved={(c) => { setClients([...clients, c]); setF({ ...f, client_id: c.id, ville: f.ville || c.ville || '' }); setNouveauClient(false); }}
        />
      </div>
    );
  }

  return (
    <form className="pile" onSubmit={submit}>
      <Champ label="Nom du projet *"><input required autoFocus value={f.nom} onChange={set('nom')} placeholder="ex. Villa R+1 — Route de l’Ourika" /></Champ>
      <Champ label="Client *">
        <div className="actions" style={{ flexWrap: 'nowrap' }}>
          <select required value={f.client_id} onChange={set('client_id')}>
            <option value="">— Choisir un client —</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
          </select>
          <button type="button" className="btn small" onClick={() => setNouveauClient(true)}>+ Client</button>
        </div>
      </Champ>
      <div className="ligne-2">
        <Champ label="Ville *">
          <select required value={f.ville} onChange={set('ville')}>
            <option value="">—</option>
            {[...new Set([...VILLES, f.ville].filter(Boolean))].map((v) => <option key={v}>{v}</option>)}
          </select>
        </Champ>
        <Champ label="Type de construction *">
          <select value={f.type_construction} onChange={set('type_construction')}>
            {Object.entries(TYPES_CONSTRUCTION).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Champ>
      </div>
      <div className="ligne-2">
        <Champ label="Adresse du terrain"><input value={f.adresse || ''} onChange={set('adresse')} /></Champ>
        <Champ label="Surface du terrain (m²)"><input type="number" min="0" step="any" value={f.surface_terrain ?? ''} onChange={set('surface_terrain')} /></Champ>
      </div>
      {initial?.id && (
        <Champ label="Statut">
          <select value={f.statut} onChange={set('statut')}>
            <option value="en_cours">En cours</option><option value="termine">Terminé</option><option value="archive">Archivé</option>
          </select>
        </Champ>
      )}
      <Champ label="Description"><textarea value={f.description || ''} onChange={set('description')} /></Champ>
      <Alerte>{err}</Alerte>
      <div className="actions">
        <button className="btn primary" disabled={busy}>{initial?.id ? 'Enregistrer' : 'Créer le projet'}</button>
        <button type="button" className="btn ghost" onClick={onCancel}>Annuler</button>
      </div>
    </form>
  );
}

export default function Projets() {
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [type, setType] = useState('');
  const [ville, setVille] = useState('');
  const recherche = useDebounce(q);
  const [projets, setProjets] = useState(null);
  const [creation, setCreation] = useState(false);
  const [err, setErr] = useState('');

  const charger = useCallback(() => {
    const p = new URLSearchParams({ q: recherche, type, ville });
    api.get(`/projets?${p}`).then(setProjets).catch((e) => setErr(e.message));
  }, [recherche, type, ville]);
  useEffect(charger, [charger]);

  return (
    <div className="page">
      <div className="page-tete">
        <h1>Projets</h1>
        <button className="btn primary" onClick={() => setCreation(true)}>+ Nouveau projet</button>
      </div>
      <div className="barre-outils">
        <input type="search" placeholder="Rechercher (projet, client, ville…)" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Rechercher un projet" />
        <select value={type} onChange={(e) => setType(e.target.value)} aria-label="Filtrer par type">
          <option value="">Tous les types</option>
          {Object.entries(TYPES_CONSTRUCTION).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select value={ville} onChange={(e) => setVille(e.target.value)} aria-label="Filtrer par ville">
          <option value="">Toutes les villes</option>
          {VILLES.map((v) => <option key={v}>{v}</option>)}
        </select>
        {projets && <span className="muted">{projets.length} projet(s)</span>}
      </div>
      <Alerte>{err}</Alerte>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Projet</th><th>Client</th><th>Ville</th><th>Type</th><th className="num">Plans</th><th>Mis à jour</th></tr></thead>
          <tbody>
            {projets?.map((p) => (
              <tr key={p.id} className="cliquable" onClick={() => nav(`/projets/${p.id}`)}>
                <td><strong>{p.nom}</strong></td>
                <td>{p.client_nom}</td>
                <td>{p.ville}</td>
                <td><span className={`badge ${p.type_construction}`}>{TYPES_CONSTRUCTION[p.type_construction]}</span></td>
                <td className="num">{p.nb_plans}</td>
                <td className="muted">{new Date(p.updated_at + 'Z').toLocaleDateString('fr-MA')}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {projets?.length === 0 && <div className="vide">{recherche || type || ville ? 'Aucun projet ne correspond.' : 'Aucun projet. Créez votre premier projet.'}</div>}
      </div>
      {creation && (
        <Modale titre="Nouveau projet" onClose={() => setCreation(false)}>
          <ProjetForm onCancel={() => setCreation(false)} onSaved={(p) => nav(`/projets/${p.id}`)} />
        </Modale>
      )}
    </div>
  );
}
