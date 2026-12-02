import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Alerte, Champ } from '../components/ui.jsx';

const ROLES = { admin: 'Administrateur', membre: 'Membre' };
const date = (s) => new Date(s.replace(' ', 'T') + 'Z').toLocaleDateString('fr-FR');

function LienInvitation({ inv, onClose }) {
  const lien = `${window.location.origin}${inv.lien}`;
  const [copie, setCopie] = useState(false);
  const copier = async () => {
    try { await navigator.clipboard.writeText(lien); setCopie(true); } catch { /* le lien reste sélectionnable */ }
  };
  const message = encodeURIComponent(`Bonjour, je vous invite à rejoindre notre cabinet sur DevisArchi : ${lien}`);
  return (
    <div className="alerte ok pile">
      <strong>Invitation créée pour {inv.email}</strong>
      <span>Envoyez-lui ce lien (valable 7 jours, utilisable une seule fois). Il ne sera plus affiché ensuite.</span>
      <input readOnly value={lien} onFocus={(e) => e.target.select()} aria-label="Lien d’invitation" />
      <div className="actions">
        <button className="btn small primary" onClick={copier}>{copie ? 'Lien copié ✓' : 'Copier le lien'}</button>
        <a className="btn small" href={`https://wa.me/?text=${message}`} target="_blank" rel="noreferrer">Envoyer par WhatsApp</a>
        <a className="btn small" href={`mailto:${inv.email}?subject=${encodeURIComponent('Invitation DevisArchi')}&body=${message}`}>Envoyer par email</a>
        <button className="btn small ghost" onClick={onClose}>Fermer</button>
      </div>
    </div>
  );
}

export default function Equipe() {
  const { user } = useAuth();
  const admin = user.role === 'admin';
  const [eq, setEq] = useState(null);
  const [f, setF] = useState({ email: '', nom: '', role: 'membre' });
  const [nouvelle, setNouvelle] = useState(null);
  const [msg, setMsg] = useState({ ok: '', err: '' });

  const charger = useCallback(() => api.get('/equipe').then(setEq).catch((e) => setMsg({ ok: '', err: e.message })), []);
  useEffect(() => { charger(); }, [charger]);
  if (!eq) return msg.err ? <Alerte>{msg.err}</Alerte> : <p className="muted">Chargement…</p>;

  const action = async (fn, ok) => {
    try { await fn(); setMsg({ ok, err: '' }); await charger(); } catch (e) { setMsg({ ok: '', err: e.message }); }
  };
  const inviter = async (e) => {
    e.preventDefault();
    try {
      const r = await api.post('/equipe/invitations', f);
      setNouvelle(r); setF({ email: '', nom: '', role: 'membre' }); setMsg({ ok: '', err: '' }); await charger();
    } catch (ex) { setMsg({ ok: '', err: ex.message }); }
  };
  const p = eq.places;
  const complet = p.max != null && p.utilisees >= p.max;

  return (
    <div className="page">
      <div className="page-tete">
        <h1>Équipe</h1>
        <span className="muted">{p.utilisees} / {p.max ?? '∞'} place(s) utilisée(s)</span>
      </div>
      <Alerte>{msg.err}</Alerte>
      <Alerte type="ok">{msg.ok}</Alerte>
      {nouvelle && <LienInvitation inv={nouvelle} onClose={() => setNouvelle(null)} />}

      <div className="table-wrap">
        <table>
          <thead><tr><th>Nom</th><th>Email</th><th>Rôle</th><th>Depuis</th><th /></tr></thead>
          <tbody>
            {eq.membres.map((m) => (
              <tr key={m.id}>
                <td><strong>{m.nom || '—'}</strong>{m.id === eq.moi && <span className="muted"> (vous)</span>}</td>
                <td>{m.email}</td>
                <td>
                  {admin && m.id !== eq.moi ? (
                    <select value={m.role} style={{ width: 'auto' }} aria-label={`Rôle de ${m.email}`}
                      onChange={(e) => action(() => api.put(`/equipe/${m.id}`, { role: e.target.value }), 'Rôle modifié')}>
                      {Object.entries(ROLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                  ) : <span className="badge">{ROLES[m.role]}</span>}
                </td>
                <td className="muted">{date(m.created_at)}</td>
                <td className="actions-cell">
                  {admin && m.id !== eq.moi && (
                    <button className="btn ghost small danger"
                      onClick={() => window.confirm(`Retirer ${m.email} du cabinet ? Son accès sera coupé immédiatement.`) && action(() => api.del(`/equipe/${m.id}`), 'Membre retiré')}>
                      Retirer
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {eq.invitations.map((i) => (
              <tr key={`i${i.id}`}>
                <td className="muted">{i.nom || '—'}</td>
                <td>{i.email}</td>
                <td><span className="badge en_cours">Invité · {ROLES[i.role]}</span></td>
                <td className="muted">expire le {date(i.expires_at)}</td>
                <td className="actions-cell">
                  <button className="btn ghost small danger" onClick={() => action(() => api.del(`/equipe/invitations/${i.id}`), 'Invitation annulée')}>Annuler</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {admin ? (
        <form className="carte pile" onSubmit={inviter}>
          <h2>Inviter un collaborateur</h2>
          {complet ? (
            <p className="muted">Toutes les places de votre formule sont utilisées. <Link to="/abonnement">Passer à une formule supérieure</Link></p>
          ) : (
            <>
              <div className="ligne-2" style={{ gridTemplateColumns: '2fr 1.5fr 1fr' }}>
                <Champ label="Email *"><input type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Champ>
                <Champ label="Nom"><input value={f.nom} onChange={(e) => setF({ ...f, nom: e.target.value })} /></Champ>
                <Champ label="Rôle">
                  <select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}>
                    {Object.entries(ROLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </Champ>
              </div>
              <button className="btn primary">Créer le lien d’invitation</button>
            </>
          )}
          <small className="muted">Membre : clients, projets, plans, analyses et devis. Administrateur : en plus, profil du cabinet, prix des matériaux, abonnement et équipe.</small>
        </form>
      ) : (
        <p className="muted">Seuls les administrateurs peuvent inviter ou retirer des collaborateurs.</p>
      )}
    </div>
  );
}
