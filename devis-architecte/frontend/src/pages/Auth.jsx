import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { Alerte, Champ } from '../components/ui.jsx';

function Cadre({ titre, children }) {
  return (
    <div className="auth-page">
      <div className="auth-carte">
        <div className="brand big">Devis<span>Archi</span></div>
        <p className="muted">Devis et métrés automatiques à partir de vos plans</p>
        <h1>{titre}</h1>
        {children}
      </div>
    </div>
  );
}

export function Login() {
  const { login } = useAuth();
  const [f, setF] = useState({ email: '', password: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try { await login(f.email, f.password); } catch (ex) { setErr(ex.message); } finally { setBusy(false); }
  };
  return (
    <Cadre titre="Connexion">
      <form onSubmit={submit} className="pile">
        <Champ label="Email"><input type="email" required autoComplete="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Champ>
        <Champ label="Mot de passe"><input type="password" required autoComplete="current-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Champ>
        <Alerte>{err}</Alerte>
        <button className="btn primary" disabled={busy}>{busy ? 'Connexion…' : 'Se connecter'}</button>
      </form>
      <p className="muted center">Pas encore de compte ? <Link to="/inscription">Créer un compte</Link></p>
    </Cadre>
  );
}

export function Register() {
  const { register } = useAuth();
  const [f, setF] = useState({ cabinet_nom: '', nom: '', email: '', password: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try { await register(f); } catch (ex) { setErr(ex.message); } finally { setBusy(false); }
  };
  return (
    <Cadre titre="Créer un compte">
      <form onSubmit={submit} className="pile">
        <Champ label="Nom du cabinet"><input required value={f.cabinet_nom} onChange={set('cabinet_nom')} /></Champ>
        <Champ label="Votre nom"><input value={f.nom} onChange={set('nom')} autoComplete="name" /></Champ>
        <Champ label="Email"><input type="email" required value={f.email} onChange={set('email')} autoComplete="email" /></Champ>
        <Champ label="Mot de passe" aide="8 caractères minimum"><input type="password" required minLength={8} value={f.password} onChange={set('password')} autoComplete="new-password" /></Champ>
        <Alerte>{err}</Alerte>
        <button className="btn primary" disabled={busy}>{busy ? 'Création…' : 'Créer mon compte (essai 14 jours)'}</button>
      </form>
      <p className="muted center">Déjà inscrit ? <Link to="/connexion">Se connecter</Link></p>
    </Cadre>
  );
}
