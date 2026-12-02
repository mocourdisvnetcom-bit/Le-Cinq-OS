import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { Alerte, Modale } from '../components/ui.jsx';
import { TYPES_CONSTRUCTION } from '../constants.js';
import { ProjetForm } from './Projets.jsx';
import PlansProjet from '../components/PlansProjet.jsx';
import AnalysePlan from '../components/AnalysePlan.jsx';
import QuantitesDevis from '../components/QuantitesDevis.jsx';
import { ListeDevis } from './Devis.jsx';

const STATUTS = { en_cours: 'En cours', termine: 'Terminé', archive: 'Archivé' };

export default function ProjetDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const [projet, setProjet] = useState(null);
  const [edition, setEdition] = useState(false);
  const [err, setErr] = useState('');

  const charger = useCallback(() => { api.get(`/projets/${id}`).then(setProjet).catch((e) => setErr(e.message)); }, [id]);
  useEffect(charger, [charger]);

  const supprimer = async () => {
    if (!window.confirm(`Supprimer le projet « ${projet.nom} » et tous ses plans ?`)) return;
    try { await api.del(`/projets/${id}`); nav('/projets'); } catch (ex) { setErr(ex.message); }
  };

  if (!projet) return err ? <Alerte>{err}</Alerte> : <p className="muted">Chargement…</p>;

  return (
    <div className="page">
      <div className="fil"><Link to="/projets">Projets</Link> / {projet.nom}</div>
      <div className="page-tete">
        <div>
          <h1>{projet.nom}</h1>
          <p className="muted" style={{ margin: '.25rem 0 0' }}>
            <span className={`badge ${projet.type_construction}`}>{TYPES_CONSTRUCTION[projet.type_construction]}</span>{' '}
            {projet.ville} · {projet.client_nom} · {STATUTS[projet.statut]}
          </p>
        </div>
        <div className="actions">
          <button className="btn" onClick={() => setEdition(true)}>Modifier</button>
          <button className="btn ghost danger" onClick={supprimer}>Supprimer</button>
        </div>
      </div>
      <Alerte>{err}</Alerte>
      <div className="carte">
        <dl className="infos">
          <dt>Client</dt><dd>{projet.client_nom}</dd>
          <dt>Ville</dt><dd>{projet.ville}</dd>
          {projet.adresse && <><dt>Adresse</dt><dd>{projet.adresse}</dd></>}
          {projet.surface_terrain && <><dt>Terrain</dt><dd>{projet.surface_terrain} m²</dd></>}
          {projet.description && <><dt>Description</dt><dd>{projet.description}</dd></>}
        </dl>
      </div>
      <PlansProjet projetId={projet.id}>
        {(plan, majPlan) => (
          <>
            <AnalysePlan key={plan.id} plan={plan} onPlanChange={majPlan} />
            {plan.analyse && <QuantitesDevis key={`q-${plan.id}`} plan={plan} />}
          </>
        )}
      </PlansProjet>
      <div className="pile">
        <h2>Devis du projet</h2>
        <ListeDevis projetId={projet.id} />
      </div>
      {edition && (
        <Modale titre="Modifier le projet" onClose={() => setEdition(false)}>
          <ProjetForm initial={projet} onCancel={() => setEdition(false)} onSaved={(p) => { setProjet(p); setEdition(false); }} />
        </Modale>
      )}
    </div>
  );
}
