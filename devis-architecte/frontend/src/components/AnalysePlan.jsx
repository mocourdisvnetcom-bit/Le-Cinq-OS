import { useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { Alerte } from './ui.jsx';

const CONFIANCE = { haute: 'ok', moyenne: 'en_cours', faible: 'erreur' };
const fmt = (n, d = 2) => Number(n || 0).toLocaleString('fr-MA', { minimumFractionDigits: 0, maximumFractionDigits: d });
const r2 = (n) => Math.round(n * 100) / 100;
const num = (v) => (v === '' || v === null || v === undefined ? null : Number(v));

function Nombre({ value, onChange, label, step = '0.01', entier }) {
  return (
    <input
      type="number" min="0" step={entier ? '1' : step} inputMode="decimal" aria-label={label}
      value={value ?? ''} onChange={(e) => onChange(e.target.value === '' ? null : e.target.value)}
      style={{ textAlign: 'right', maxWidth: 110 }}
    />
  );
}

export default function AnalysePlan({ plan, onPlanChange }) {
  const [brouillon, setBrouillon] = useState(plan.analyse);
  const [modifie, setModifie] = useState(false);
  const [busy, setBusy] = useState(null); // 'analyse' | 'save'
  const [msg, setMsg] = useState({ ok: '', err: '' });

  // Nouvelle version de l'analyse (lancée ou enregistrée) → on repart de la version serveur.
  useEffect(() => { setBrouillon(plan.analyse); setModifie(false); }, [plan.analyse]);

  const maj = (fn) => { setBrouillon((b) => { const c = structuredClone(b); fn(c); return c; }); setModifie(true); setMsg({ ok: '', err: '' }); };

  const totaux = useMemo(() => {
    if (!brouillon) return null;
    const s = (l, f) => r2(l.reduce((a, x) => a + (Number(f(x)) || 0), 0));
    return {
      surface: s(brouillon.pieces, (p) => p.surface_m2),
      ext: s(brouillon.murs.filter((m) => m.type === 'exterieur'), (m) => m.longueur_m),
      int: s(brouillon.murs.filter((m) => m.type === 'interieur'), (m) => m.longueur_m),
    };
  }, [brouillon]);

  const analyser = async () => {
    if (plan.analyse && !window.confirm('Relancer l’analyse ? Vos corrections actuelles seront remplacées.')) return;
    setBusy('analyse'); setMsg({ ok: '', err: '' });
    try { onPlanChange(await api.post(`/plans/${plan.id}/analyse`)); setMsg({ ok: 'Analyse terminée — vérifiez et corrigez les valeurs si besoin.', err: '' }); }
    catch (e) {
      setMsg({ ok: '', err: e.message });
      try { onPlanChange(await api.get(`/plans/${plan.id}`)); } catch { /* ignore */ }
    } finally { setBusy(null); }
  };

  const enregistrer = async () => {
    setBusy('save');
    try { onPlanChange(await api.put(`/plans/${plan.id}/analyse`, brouillon)); setMsg({ ok: 'Corrections enregistrées', err: '' }); }
    catch (e) { setMsg({ ok: '', err: e.message }); } finally { setBusy(null); }
  };

  const setPiece = (i, k, v) => maj((b) => {
    const p = b.pieces[i];
    p[k] = k === 'nom' || k === 'niveau' ? v : num(v);
    // longueur × largeur → surface (si les deux sont renseignées)
    if ((k === 'longueur_m' || k === 'largeur_m') && p.longueur_m != null && p.largeur_m != null) p.surface_m2 = r2(p.longueur_m * p.largeur_m);
  });
  const setMur = (i, k, v) => maj((b) => { b.murs[i][k] = ['designation', 'type'].includes(k) ? v : num(v); });

  return (
    <div className="pile" style={{ borderTop: '1px solid var(--border)', paddingTop: '1rem' }}>
      <div className="section-tete">
        <h2>Métré automatique (IA)</h2>
        <div className="actions">
          {modifie && <button className="btn ghost" onClick={() => { setBrouillon(plan.analyse); setModifie(false); }} disabled={!!busy}>Annuler les modifications</button>}
          {modifie && <button className="btn primary" onClick={enregistrer} disabled={!!busy}>{busy === 'save' ? 'Enregistrement…' : 'Enregistrer les corrections'}</button>}
          <button className={`btn ${plan.analyse ? '' : 'primary'}`} onClick={analyser} disabled={!!busy || plan.analyse_statut === 'en_cours'}>
            {busy === 'analyse' ? <><span className="spinner" /> Analyse en cours…</> : plan.analyse ? 'Relancer l’analyse' : 'Analyser le plan avec l’IA'}
          </button>
        </div>
      </div>

      {busy === 'analyse' && <Alerte type="info">Claude lit le plan (cotes, surfaces, ouvertures). Cela prend en général 30 secondes à 2 minutes.</Alerte>}
      <Alerte>{msg.err || (!busy && plan.analyse_statut === 'erreur' ? `Dernière analyse en échec : ${plan.analyse_erreur}` : '')}</Alerte>
      <Alerte type="ok">{msg.ok}</Alerte>

      {!brouillon && !busy && <p className="muted">Lancez l’analyse pour obtenir automatiquement les surfaces des pièces, les longueurs de murs et le nombre de portes et fenêtres. Vous pourrez corriger chaque valeur.</p>}

      {brouillon && (
        <>
          <div className="stats">
            <div className="stat"><div className="v">{fmt(totaux.surface)} m²</div><div className="l">Surface des pièces</div></div>
            <div className="stat"><div className="v">{fmt(totaux.ext)} ml</div><div className="l">Murs extérieurs</div></div>
            <div className="stat"><div className="v">{fmt(totaux.int)} ml</div><div className="l">Murs intérieurs</div></div>
            <div className="stat"><div className="v">{brouillon.portes ?? 0}</div><div className="l">Portes</div></div>
            <div className="stat"><div className="v">{brouillon.fenetres ?? 0}</div><div className="l">Fenêtres</div></div>
          </div>
          <p className="muted" style={{ fontSize: '.88rem' }}>
            {brouillon.titre && <><strong>{brouillon.titre}</strong> · </>}Échelle {brouillon.echelle} ·{' '}
            Confiance <span className={`badge ${CONFIANCE[brouillon.confiance]}`}>{brouillon.confiance}</span>
            {brouillon.source === 'corrigee' && <> · <span className="badge">corrigé manuellement</span></>}
          </p>

          <h3 style={{ margin: '.5rem 0 0', fontSize: '.95rem' }}>Pièces</h3>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Pièce</th><th>Niveau</th><th className="num">Longueur (m)</th><th className="num">Largeur (m)</th><th className="num">Surface (m²)</th><th /></tr></thead>
              <tbody>
                {brouillon.pieces.map((p, i) => (
                  <tr key={i}>
                    <td><input value={p.nom} onChange={(e) => setPiece(i, 'nom', e.target.value)} aria-label={`Nom pièce ${i + 1}`} /></td>
                    <td><input value={p.niveau} onChange={(e) => setPiece(i, 'niveau', e.target.value)} aria-label={`Niveau pièce ${i + 1}`} style={{ maxWidth: 90 }} /></td>
                    <td className="num"><Nombre value={p.longueur_m} onChange={(v) => setPiece(i, 'longueur_m', v)} label={`Longueur ${p.nom}`} /></td>
                    <td className="num"><Nombre value={p.largeur_m} onChange={(v) => setPiece(i, 'largeur_m', v)} label={`Largeur ${p.nom}`} /></td>
                    <td className="num"><Nombre value={p.surface_m2} onChange={(v) => setPiece(i, 'surface_m2', v)} label={`Surface ${p.nom}`} /></td>
                    <td className="actions-cell"><button className="btn ghost small danger" onClick={() => maj((b) => b.pieces.splice(i, 1))} aria-label={`Supprimer ${p.nom}`}>✕</button></td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr><td colSpan={4}>Total</td><td className="num">{fmt(totaux.surface)} m²</td><td /></tr></tfoot>
            </table>
          </div>
          <div><button className="btn small" onClick={() => maj((b) => b.pieces.push({ nom: 'Nouvelle pièce', niveau: b.pieces.at(-1)?.niveau || 'RDC', surface_m2: 0, longueur_m: null, largeur_m: null }))}>+ Ajouter une pièce</button></div>

          <h3 style={{ margin: '.5rem 0 0', fontSize: '.95rem' }}>Murs</h3>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Désignation</th><th>Type</th><th className="num">Longueur (ml)</th><th className="num">Épaisseur (cm)</th><th /></tr></thead>
              <tbody>
                {brouillon.murs.map((m, i) => (
                  <tr key={i}>
                    <td><input value={m.designation} onChange={(e) => setMur(i, 'designation', e.target.value)} aria-label={`Désignation mur ${i + 1}`} /></td>
                    <td>
                      <select value={m.type} onChange={(e) => setMur(i, 'type', e.target.value)} aria-label={`Type mur ${i + 1}`} style={{ width: 'auto' }}>
                        <option value="exterieur">Extérieur</option><option value="interieur">Intérieur</option>
                      </select>
                    </td>
                    <td className="num"><Nombre value={m.longueur_m} onChange={(v) => setMur(i, 'longueur_m', v)} label={`Longueur ${m.designation}`} /></td>
                    <td className="num"><Nombre value={m.epaisseur_cm} onChange={(v) => setMur(i, 'epaisseur_cm', v)} label={`Épaisseur ${m.designation}`} step="1" /></td>
                    <td className="actions-cell"><button className="btn ghost small danger" onClick={() => maj((b) => b.murs.splice(i, 1))} aria-label={`Supprimer ${m.designation}`}>✕</button></td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr><td colSpan={2}>Total (ext. / int.)</td><td className="num">{fmt(totaux.ext)} / {fmt(totaux.int)}</td><td colSpan={2} /></tr></tfoot>
            </table>
          </div>
          <div><button className="btn small" onClick={() => maj((b) => b.murs.push({ designation: 'Nouveau mur', type: 'interieur', longueur_m: 0, epaisseur_cm: null }))}>+ Ajouter un mur</button></div>

          <h3 style={{ margin: '.5rem 0 0', fontSize: '.95rem' }}>Ouvertures et hauteur</h3>
          <div className="table-wrap">
            <table>
              <tbody>
                <tr><td>Nombre de portes</td><td className="num"><Nombre entier value={brouillon.portes} onChange={(v) => maj((b) => { b.portes = num(v); })} label="Nombre de portes" /></td></tr>
                <tr><td>Nombre de fenêtres (y compris portes-fenêtres)</td><td className="num"><Nombre entier value={brouillon.fenetres} onChange={(v) => maj((b) => { b.fenetres = num(v); })} label="Nombre de fenêtres" /></td></tr>
                <tr><td>Hauteur sous plafond (m)</td><td className="num"><Nombre value={brouillon.hauteur_sous_plafond_m} onChange={(v) => maj((b) => { b.hauteur_sous_plafond_m = num(v); })} label="Hauteur sous plafond" /></td></tr>
              </tbody>
            </table>
          </div>

          {brouillon.remarques?.length > 0 && (
            <div className="alerte info">
              <strong>Remarques de l’IA</strong>
              <ul style={{ margin: '.3rem 0 0', paddingLeft: '1.2rem' }}>{brouillon.remarques.map((r, i) => <li key={i}>{r}</li>)}</ul>
            </div>
          )}
        </>
      )}
    </div>
  );
}
