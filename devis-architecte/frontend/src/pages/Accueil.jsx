import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Alerte } from '../components/ui.jsx';
import GraphiqueMois, { nomMois } from '../components/GraphiqueMois.jsx';
import { formatDH, TYPES_CONSTRUCTION } from '../constants.js';

function Evolution({ actuel, precedent }) {
  if (!precedent) return null;
  const pct = Math.round(((actuel - precedent) / precedent) * 100);
  return <span className={pct >= 0 ? 'hausse' : 'baisse'}>{pct >= 0 ? '▲' : '▼'} {Math.abs(pct)} % vs mois dernier</span>;
}

export default function Accueil() {
  const { user } = useAuth();
  const [t, setT] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => { api.get('/tableau-de-bord').then(setT).catch((e) => setErr(e.message)); }, []);
  if (err) return <Alerte>{err}</Alerte>;
  if (!t) return <p className="muted">Chargement…</p>;

  const moisCourant = nomMois(t.par_mois.at(-1).mois, true);
  const rien = t.projets.en_cours === 0 && t.devis.en_attente === 0 && t.encaisse_12_mois === 0;

  return (
    <div className="page">
      <div className="page-tete">
        <div>
          <h1>Bonjour{user.nom ? ` ${user.nom.split(' ')[0]}` : ''}</h1>
          <p className="muted" style={{ margin: '.25rem 0 0' }}>Situation de {user.cabinet_nom} en {moisCourant}</p>
        </div>
        <Link className="btn primary" to="/projets">+ Nouveau projet</Link>
      </div>

      {rien && (
        <div className="carte pile">
          <h2>Pour démarrer</h2>
          <ol className="etapes">
            <li>Complétez <Link to="/cabinet">votre cabinet</Link> (logo, ICE, RIB) : ces informations apparaissent sur vos devis et factures.</li>
            <li>Ajoutez un <Link to="/clients">client</Link>, puis un <Link to="/projets">projet</Link>.</li>
            <li>Importez un plan dans le projet et lancez l’analyse : les quantités et le devis sont calculés automatiquement.</li>
          </ol>
        </div>
      )}

      <div className="stats kpi">
        <div className="stat">
          <div className="l">Encaissé en {nomMois(t.par_mois.at(-1).mois)}</div>
          <div className="v">{formatDH(t.mois.encaisse)}</div>
          <div className="s"><Evolution actuel={t.mois.encaisse} precedent={t.mois.encaisse_precedent} /></div>
        </div>
        <Link className="stat" to="/factures">
          <div className="l">Reste à encaisser</div>
          <div className="v">{formatDH(t.a_encaisser)}</div>
          <div className="s">{t.en_retard.nombre > 0 ? <span className="baisse">⚠ {formatDH(t.en_retard.montant)} en retard ({t.en_retard.nombre})</span> : 'Aucun retard'}</div>
        </Link>
        <Link className="stat" to="/devis">
          <div className="l">Devis en attente de réponse</div>
          <div className="v">{t.devis.en_attente}</div>
          <div className="s">{formatDH(t.devis.montant_en_attente)} TTC{t.devis.brouillons ? ` · ${t.devis.brouillons} brouillon(s)` : ''}</div>
        </Link>
        <div className="stat">
          <div className="l">Taux d’acceptation (12 mois)</div>
          <div className="v">{t.devis.taux_acceptation == null ? '—' : `${t.devis.taux_acceptation} %`}</div>
          <div className="s">{t.devis.decides ? `sur ${t.devis.decides} devis acceptés ou refusés` : 'Pas encore de réponse client'}</div>
        </div>
      </div>

      <div className="carte pile">
        <div className="section-tete">
          <h2>Encaissements des 12 derniers mois</h2>
          <span className="muted">Total : {formatDH(t.encaisse_12_mois)}</span>
        </div>
        <GraphiqueMois donnees={t.par_mois} />
      </div>

      <div className="grille-2">
        <div className="carte pile">
          <div className="section-tete"><h2>À faire</h2></div>
          {t.en_retard.factures.length === 0 && t.devis.a_relancer.length === 0 && <p className="muted" style={{ margin: 0 }}>Rien d’urgent. ✓</p>}
          <ul className="liste-actions">
            {t.en_retard.factures.map((f) => (
              <li key={`f${f.id}`}>
                <span className="badge erreur">Retard {f.jours_retard} j</span>
                <Link to={`/factures/${f.id}`}>Facture {f.numero}</Link>
                <span className="muted">{f.client_nom}</span>
                <span className="num">{formatDH(f.reste)}</span>
              </li>
            ))}
            {t.devis.a_relancer.map((d) => (
              <li key={`d${d.id}`}>
                <span className="badge en_cours">À relancer</span>
                <Link to={`/devis/${d.id}`}>Devis {d.numero}</Link>
                <span className="muted">{d.client_nom} · sans nouvelles depuis {d.jours} j</span>
                <span className="num">{formatDH(d.total_ttc)}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="carte pile">
          <div className="section-tete">
            <h2>Projets en cours ({t.projets.en_cours})</h2>
            <Link to="/projets">Tous les projets</Link>
          </div>
          {t.projets.recents.length === 0 && <p className="muted" style={{ margin: 0 }}>Aucun projet en cours.</p>}
          <ul className="liste-actions">
            {t.projets.recents.map((p) => (
              <li key={p.id}>
                <span className={`badge ${p.type_construction}`}>{TYPES_CONSTRUCTION[p.type_construction]}</span>
                <Link to={`/projets/${p.id}`}>{p.nom}</Link>
                <span className="muted">{p.client_nom} · {p.ville}</span>
                <span className="muted num">{p.nb_plans} plan(s) · {p.nb_devis} devis</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {t.abonnement.nom && (
        <p className="muted" style={{ margin: 0 }}>
          Formule {t.abonnement.nom}
          {t.abonnement.analyses_max != null && ` · ${t.abonnement.restantes} analyse(s) restante(s) sur ${t.abonnement.analyses_max}`}
          {t.abonnement.date_fin && ` · jusqu’au ${new Date(t.abonnement.date_fin).toLocaleDateString('fr-FR')}`}
          {' · '}<Link to="/abonnement">Gérer</Link>
        </p>
      )}
    </div>
  );
}
