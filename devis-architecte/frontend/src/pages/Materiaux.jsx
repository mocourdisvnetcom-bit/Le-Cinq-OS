import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Alerte } from '../components/ui.jsx';
import { formatDH } from '../constants.js';

export default function Materiaux() {
  const { user } = useAuth();
  const admin = user.role === 'admin';
  const [villes, setVilles] = useState([]);
  const [ville, setVille] = useState('Casablanca');
  const [liste, setListe] = useState(null);
  const [edits, setEdits] = useState({});
  const [msg, setMsg] = useState({ ok: '', err: '' });

  useEffect(() => { api.get('/materiaux/villes').then(setVilles).catch(() => {}); }, []);
  useEffect(() => { setEdits({}); api.get(`/materiaux?ville=${encodeURIComponent(ville)}`).then(setListe).catch((e) => setMsg({ ok: '', err: e.message })); }, [ville]);

  const enregistrer = async (code, prix) => {
    try {
      const m = await api.put(`/materiaux/${code}`, { ville, prix });
      setListe((l) => l.map((x) => (x.code === code ? m : x)));
      setEdits((e) => { const c = { ...e }; delete c[code]; return c; });
      setMsg({ ok: prix === null ? `${m.nom} : prix par défaut rétabli` : `${m.nom} : ${formatDH(m.prix)} (${ville})`, err: '' });
    } catch (e) { setMsg({ ok: '', err: e.message }); }
  };

  let cat = null;
  return (
    <div className="page">
      <div className="page-tete">
        <h1>Matériaux et prix</h1>
        <select value={ville} onChange={(e) => setVille(e.target.value)} aria-label="Ville" style={{ width: 'auto' }}>
          {villes.map((v) => <option key={v}>{v}</option>)}
        </select>
      </div>
      <p className="muted" style={{ margin: 0 }}>Prix HT en DH utilisés pour les devis des projets situés à {ville}. {admin ? 'Modifiez un prix pour l’adapter à vos fournisseurs.' : 'Seuls les administrateurs peuvent modifier les prix.'}</p>
      <Alerte>{msg.err}</Alerte>
      <Alerte type="ok">{msg.ok}</Alerte>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Matériau / ouvrage</th><th>Unité</th><th className="num">Prix par défaut</th><th className="num">Votre prix HT (DH)</th><th /></tr></thead>
          <tbody>
            {liste?.flatMap((m) => {
              const rows = [];
              if (m.categorie !== cat) { cat = m.categorie; rows.push(<tr key={`c-${cat}`}><td colSpan={5} style={{ background: 'var(--surface-2)', fontWeight: 700 }}>{cat}</td></tr>); }
              const val = edits[m.code] ?? m.prix;
              rows.push(
                <tr key={m.code}>
                  <td>{m.nom} {m.personnalise && <span className="badge en_cours">personnalisé</span>}</td>
                  <td>{m.unite}</td>
                  <td className="num muted">{formatDH(m.prix_defaut)}</td>
                  <td className="num">
                    <input type="number" min="0" step="any" value={val} readOnly={!admin} aria-label={`Prix ${m.nom}`} style={{ maxWidth: 120, textAlign: 'right' }}
                      onChange={(e) => setEdits({ ...edits, [m.code]: e.target.value })}
                      onKeyDown={(e) => e.key === 'Enter' && edits[m.code] !== undefined && enregistrer(m.code, edits[m.code])} />
                  </td>
                  <td className="actions-cell">
                    {edits[m.code] !== undefined && <button className="btn small primary" onClick={() => enregistrer(m.code, edits[m.code])}>OK</button>}
                    {m.personnalise && edits[m.code] === undefined && <button className="btn ghost small" onClick={() => enregistrer(m.code, null)}>Rétablir</button>}
                  </td>
                </tr>,
              );
              return rows;
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
