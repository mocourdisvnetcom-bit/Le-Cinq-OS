import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { useFichierProtege } from '../hooks.js';
import { Alerte } from './ui.jsx';

const ACCEPT = 'application/pdf,image/jpeg,image/png';
const MAX_MO = 20;
const taille = (o) => (o > 1048576 ? `${(o / 1048576).toFixed(1)} Mo` : `${Math.max(1, Math.round(o / 1024))} Ko`);
const icone = (m) => (m === 'application/pdf' ? '📄' : '🖼️');

export function Apercu({ plan }) {
  const { url, erreur } = useFichierProtege(plan ? `/plans/${plan.id}/fichier` : null, plan?.id);
  if (!plan) return <div className="apercu"><span className="muted">Sélectionnez un plan</span></div>;
  if (erreur) return <div className="apercu"><Alerte>{erreur}</Alerte></div>;
  if (!url) return <div className="apercu"><span className="spinner" /></div>;
  return (
    <div className="apercu">
      {plan.mime_type === 'application/pdf'
        ? <iframe src={url} title={`Aperçu de ${plan.nom_original}`} />
        : <img src={url} alt={`Plan ${plan.nom_original}`} />}
    </div>
  );
}

export default function PlansProjet({ projetId, onChange, children }) {
  const [plans, setPlans] = useState(null);
  const [selection, setSelection] = useState(null);
  const [envoi, setEnvoi] = useState(null);
  const [survol, setSurvol] = useState(false);
  const [err, setErr] = useState('');
  const inputRef = useRef();

  const charger = useCallback(async (selectId) => {
    try {
      const l = await api.get(`/projets/${projetId}/plans`);
      setPlans(l);
      setSelection((s) => l.find((p) => p.id === (selectId ?? s?.id)) || l[0] || null);
    } catch (e) { setErr(e.message); }
  }, [projetId]);
  useEffect(() => { charger(); }, [charger]);

  const importer = async (fichiers) => {
    setErr('');
    let dernier = null;
    for (const f of fichiers) {
      if (!ACCEPT.split(',').includes(f.type)) { setErr(`« ${f.name} » : format non accepté (PDF, JPG ou PNG).`); continue; }
      if (f.size > MAX_MO * 1048576) { setErr(`« ${f.name} » dépasse ${MAX_MO} Mo.`); continue; }
      setEnvoi(f.name);
      try { dernier = await api.upload(`/projets/${projetId}/plans`, 'plan', f); } catch (e) { setErr(`« ${f.name} » : ${e.message}`); }
    }
    setEnvoi(null);
    if (dernier) { await charger(dernier.id); onChange?.(); }
  };

  const supprimer = async (p) => {
    if (!window.confirm(`Supprimer le plan « ${p.nom_original} » ?`)) return;
    try { await api.del(`/plans/${p.id}`); await charger(selection?.id === p.id ? -1 : undefined); onChange?.(); } catch (e) { setErr(e.message); }
  };

  const majPlan = (p) => { setPlans((l) => l.map((x) => (x.id === p.id ? p : x))); setSelection(p); };

  return (
    <div className="carte pile">
      <div className="section-tete">
        <h2>Plans {plans && <span className="muted">({plans.length})</span>}</h2>
      </div>
      <div className="grille-2" style={{ gridTemplateColumns: 'minmax(220px, 1fr) 2.4fr' }}>
        <div className="pile">
          <div
            className={`dropzone ${survol ? 'actif' : ''}`}
            role="button" tabIndex={0}
            onClick={() => inputRef.current.click()}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && inputRef.current.click()}
            onDragOver={(e) => { e.preventDefault(); setSurvol(true); }}
            onDragLeave={() => setSurvol(false)}
            onDrop={(e) => { e.preventDefault(); setSurvol(false); importer([...e.dataTransfer.files]); }}
          >
            {envoi ? <><span className="spinner" /> Envoi de {envoi}…</> : <>Glissez un plan ici<br /><small>ou cliquez — PDF, JPG, PNG · {MAX_MO} Mo max</small></>}
          </div>
          <input ref={inputRef} type="file" accept={ACCEPT} multiple hidden onChange={(e) => { importer([...e.target.files]); e.target.value = ''; }} />
          <Alerte>{err}</Alerte>
          <div className="plans-liste">
            {plans?.map((p) => (
              <button key={p.id} className={`plan-item ${selection?.id === p.id ? 'actif' : ''}`} onClick={() => setSelection(p)}>
                <span>{icone(p.mime_type)}</span>
                <span className="nom" title={p.nom_original}>{p.nom_original}<br /><small className="muted">{taille(p.taille)} · {new Date(p.created_at + 'Z').toLocaleDateString('fr-MA')}</small></span>
                {p.analyse_statut === 'terminee' && <span className="badge ok" title="Analysé">✓</span>}
              </button>
            ))}
            {plans?.length === 0 && <p className="muted">Aucun plan importé.</p>}
          </div>
        </div>
        <div className="pile">
          <Apercu plan={selection} />
          {selection && (
            <div className="actions">
              <span className="muted" style={{ flex: 1 }}>{selection.nom_original}</span>
              <button className="btn ghost small danger" onClick={() => supprimer(selection)}>Supprimer ce plan</button>
            </div>
          )}
        </div>
      </div>
      {selection && children?.(selection, majPlan)}
    </div>
  );
}
