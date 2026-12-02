import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Alerte, Champ } from '../components/ui.jsx';
import { VILLES } from '../constants.js';
import { useFichierProtege } from '../hooks.js';

const FORMULES = { essai: 'Essai gratuit', solo: 'Solo', cabinet: 'Cabinet', entreprise: 'Entreprise' };

export default function Cabinet() {
  const { user, setUser } = useAuth();
  const admin = user.role === 'admin';
  const [cab, setCab] = useState(null);
  const [f, setF] = useState({});
  const [msg, setMsg] = useState({ ok: '', err: '' });
  const [logoVersion, setLogoVersion] = useState(0);
  const fileRef = useRef();
  const logo = useFichierProtege(cab?.has_logo ? '/cabinet/logo' : null, logoVersion);

  useEffect(() => {
    api.get('/cabinet').then((c) => { setCab(c); setF(c); }).catch((e) => setMsg({ ok: '', err: e.message }));
  }, []);

  if (!cab) return msg.err ? <Alerte>{msg.err}</Alerte> : <p className="muted">Chargement…</p>;

  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const enregistrer = async (e) => {
    e.preventDefault();
    try {
      const c = await api.put('/cabinet', { nom: f.nom, adresse: f.adresse, telephone: f.telephone, ville: f.ville, ice: f.ice, email: f.email, identifiant_fiscal: f.identifiant_fiscal, rc: f.rc, patente: f.patente, rib: f.rib });
      setCab(c); setF(c); setUser({ ...user, cabinet_nom: c.nom });
      setMsg({ ok: 'Profil enregistré', err: '' });
    } catch (ex) { setMsg({ ok: '', err: ex.message }); }
  };
  const envoyerLogo = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try { const c = await api.upload('/cabinet/logo', 'logo', file); setCab(c); setLogoVersion((v) => v + 1); setMsg({ ok: 'Logo mis à jour', err: '' }); }
    catch (ex) { setMsg({ ok: '', err: ex.message }); }
  };
  const supprimerLogo = async () => {
    try { setCab(await api.del('/cabinet/logo')); setMsg({ ok: 'Logo supprimé', err: '' }); } catch (ex) { setMsg({ ok: '', err: ex.message }); }
  };

  return (
    <div className="page">
      <div className="page-tete"><h1>Mon cabinet</h1></div>
      <div className="grille-2">
        <form className="carte pile" onSubmit={enregistrer}>
          <h2>Informations</h2>
          {!admin && <p className="muted">Seuls les administrateurs peuvent modifier le profil du cabinet.</p>}
          <fieldset disabled={!admin} className="pile" style={{ border: 0, padding: 0, margin: 0 }}>
          <Champ label="Nom du cabinet"><input required value={f.nom || ''} onChange={set('nom')} /></Champ>
          <Champ label="Adresse"><input value={f.adresse || ''} onChange={set('adresse')} /></Champ>
          <div className="ligne-2">
            <Champ label="Ville">
              <select value={f.ville || ''} onChange={set('ville')}>
                <option value="">—</option>
                {VILLES.map((v) => <option key={v}>{v}</option>)}
              </select>
            </Champ>
            <Champ label="Téléphone"><input value={f.telephone || ''} onChange={set('telephone')} placeholder="+212 5 22 …" /></Champ>
          </div>
          <div className="ligne-2">
            <Champ label="Email de contact"><input type="email" value={f.email || ''} onChange={set('email')} /></Champ>
            <Champ label="ICE"><input value={f.ice || ''} onChange={set('ice')} /></Champ>
          </div>
          <h2 style={{ marginTop: '.5rem' }}>Mentions légales (factures)</h2>
          <div className="ligne-2" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
            <Champ label="Identifiant fiscal (IF)"><input value={f.identifiant_fiscal || ''} onChange={set('identifiant_fiscal')} /></Champ>
            <Champ label="RC"><input value={f.rc || ''} onChange={set('rc')} /></Champ>
            <Champ label="Patente"><input value={f.patente || ''} onChange={set('patente')} /></Champ>
          </div>
          <Champ label="RIB (24 chiffres)" aide="Imprimé sur les factures pour le règlement par virement"><input value={f.rib || ''} onChange={set('rib')} /></Champ>
          </fieldset>
          <Alerte>{msg.err}</Alerte>
          <Alerte type="ok">{msg.ok}</Alerte>
          {admin && <button className="btn primary">Enregistrer</button>}
        </form>

        <div className="pile">
          <div className="carte pile">
            <h2>Logo</h2>
            <div className="logo-zone">
              {logo.url ? <img src={logo.url} alt="Logo du cabinet" /> : <span className="muted">Aucun logo</span>}
            </div>
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={envoyerLogo} />
            {admin && <div className="actions">
              <button type="button" className="btn" onClick={() => fileRef.current.click()}>{cab.has_logo ? 'Changer le logo' : 'Importer un logo'}</button>
              {cab.has_logo && <button type="button" className="btn ghost danger" onClick={supprimerLogo}>Supprimer</button>}
            </div>}
            <small className="muted">PNG, JPG ou WebP — 2 Mo maximum. Il apparaîtra sur vos devis.</small>
          </div>
          <MotDePasse />
          {cab.abonnement && (
            <div className="carte pile">
              <h2>Abonnement</h2>
              <p><strong>{FORMULES[cab.abonnement.formule]}</strong> — {cab.abonnement.expire ? 'expiré' : 'actif'}</p>
              {cab.abonnement.date_fin && <p className="muted">Jusqu’au {new Date(cab.abonnement.date_fin).toLocaleDateString('fr-MA')}</p>}
              <p className="muted">Analyses utilisées : {cab.abonnement.analyses_utilisees} / {cab.abonnement.analyses_max ?? 'illimité'}</p>
              <Link to="/abonnement">Gérer l’abonnement</Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function MotDePasse() {
  const [f, setF] = useState({ actuel: '', nouveau: '' });
  const [msg, setMsg] = useState({ ok: '', err: '' });
  const submit = async (e) => {
    e.preventDefault();
    try { await api.put('/auth/mot-de-passe', f); setF({ actuel: '', nouveau: '' }); setMsg({ ok: 'Mot de passe modifié', err: '' }); }
    catch (ex) { setMsg({ ok: '', err: ex.message }); }
  };
  return (
    <form className="carte pile" onSubmit={submit}>
      <h2>Mon mot de passe</h2>
      <Champ label="Mot de passe actuel"><input type="password" required autoComplete="current-password" value={f.actuel} onChange={(e) => setF({ ...f, actuel: e.target.value })} /></Champ>
      <Champ label="Nouveau mot de passe" aide="8 caractères minimum"><input type="password" required minLength={8} autoComplete="new-password" value={f.nouveau} onChange={(e) => setF({ ...f, nouveau: e.target.value })} /></Champ>
      <Alerte>{msg.err}</Alerte>
      <Alerte type="ok">{msg.ok}</Alerte>
      <button className="btn">Changer le mot de passe</button>
    </form>
  );
}
