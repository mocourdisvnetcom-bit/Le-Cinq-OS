import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Alerte, Champ } from '../components/ui.jsx';

export default function Invitation() {
  const { token } = useParams();
  const { ouvrirSession } = useAuth();
  const nav = useNavigate();
  const [inv, setInv] = useState(null);
  const [f, setF] = useState({ nom: '', password: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get(`/invitations/${encodeURIComponent(token)}`).then((i) => { setInv(i); setF((x) => ({ ...x, nom: i.nom || '' })); }).catch((e) => setErr(e.message));
  }, [token]);

  const accepter = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try { ouvrirSession(await api.post(`/invitations/${encodeURIComponent(token)}/accepter`, f)); nav('/projets'); }
    catch (ex) { setErr(ex.message); setBusy(false); }
  };

  return (
    <div className="auth-page">
      <div className="auth-carte">
        <div className="brand big">Devis<span>Archi</span></div>
        {!inv ? (
          err ? <><Alerte>{err}</Alerte><p className="muted center"><Link to="/connexion">Aller à la connexion</Link></p></> : <p className="muted">Chargement…</p>
        ) : (
          <>
            <h1>Rejoindre {inv.cabinet_nom}</h1>
            <p className="muted">Vous êtes invité(e) en tant que {inv.role === 'admin' ? 'administrateur' : 'membre'}. Choisissez votre mot de passe pour activer votre compte.</p>
            <form className="pile" onSubmit={accepter}>
              <Champ label="Email"><input value={inv.email} readOnly /></Champ>
              <Champ label="Votre nom"><input value={f.nom} onChange={(e) => setF({ ...f, nom: e.target.value })} autoComplete="name" /></Champ>
              <Champ label="Mot de passe" aide="8 caractères minimum"><input type="password" required minLength={8} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} autoComplete="new-password" /></Champ>
              <Alerte>{err}</Alerte>
              <button className="btn primary" disabled={busy}>{busy ? 'Activation…' : 'Activer mon compte'}</button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
