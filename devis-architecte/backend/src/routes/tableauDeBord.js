import { Router } from 'express';
import { getDb } from '../db/index.js';
import { requireAuth } from '../middleware/auth.js';
import { situation } from '../services/abonnements.js';

const r2 = (n) => Math.round((n || 0) * 100) / 100;
const router = Router();
router.use(requireAuth);

/** Les 12 derniers mois (AAAA-MM), du plus ancien au mois courant. */
export function douzeMois(ref = new Date()) {
  const out = [];
  for (let i = 11; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(ref.getUTCFullYear(), ref.getUTCMonth() - i, 1));
    out.push(d.toISOString().slice(0, 7));
  }
  return out;
}

router.get('/', (req, res) => {
  const db = getDb();
  const cab = req.cabinetId;
  const mois = douzeMois();
  const debut = `${mois[0]}-01`;

  // Encaissements et facturation par mois (factures annulées exclues)
  const enc = Object.fromEntries(db.prepare(`
    SELECT substr(pa.date_paiement, 1, 7) AS m, SUM(pa.montant) AS v
      FROM paiements pa JOIN factures f ON f.id = pa.facture_id
     WHERE f.cabinet_id = ? AND f.statut <> 'annulee' AND pa.date_paiement >= ?
     GROUP BY m`).all(cab, debut).map((x) => [x.m, x.v]));
  const fac = Object.fromEntries(db.prepare(`
    SELECT substr(date_facture, 1, 7) AS m, SUM(total_ttc) AS v FROM factures
     WHERE cabinet_id = ? AND statut <> 'annulee' AND date_facture >= ? GROUP BY m`).all(cab, debut).map((x) => [x.m, x.v]));
  const parMois = mois.map((m) => ({ mois: m, encaisse: r2(enc[m]), facture: r2(fac[m]) }));
  const courant = parMois.at(-1);
  const precedent = parMois.at(-2);

  // Factures : reste à encaisser, retards
  const ouvertes = db.prepare(`
    SELECT f.id, f.numero, f.client_nom, f.date_echeance, f.total_ttc,
           f.total_ttc - COALESCE((SELECT SUM(montant) FROM paiements WHERE facture_id = f.id), 0) AS reste,
           (f.date_echeance < date('now')) AS en_retard,
           CAST(julianday('now') - julianday(f.date_echeance) AS INTEGER) AS jours_retard
      FROM factures f WHERE f.cabinet_id = ? AND f.statut = 'emise' ORDER BY f.date_echeance`).all(cab);
  const retards = ouvertes.filter((f) => f.en_retard);

  // Devis
  const d = db.prepare(`
    SELECT SUM(statut = 'envoye') AS en_attente,
           COALESCE(SUM(CASE WHEN statut = 'envoye' THEN total_ttc END), 0) AS montant_en_attente,
           SUM(statut = 'brouillon') AS brouillons,
           SUM(statut = 'accepte' AND date_devis >= @debut) AS acceptes,
           SUM(statut = 'refuse' AND date_devis >= @debut) AS refuses
      FROM devis WHERE cabinet_id = @cab`).get({ cab, debut });
  const decides = (d.acceptes || 0) + (d.refuses || 0);
  const aRelancer = db.prepare(`
    SELECT d.id, d.numero, d.total_ttc, c.nom AS client_nom, p.nom AS projet_nom,
           CAST(julianday('now') - julianday(COALESCE(d.derniere_relance, d.date_envoi, d.date_devis)) AS INTEGER) AS jours
      FROM devis d JOIN projets p ON p.id = d.projet_id JOIN clients c ON c.id = p.client_id
     WHERE d.cabinet_id = ? AND d.statut = 'envoye'
       AND COALESCE(d.derniere_relance, d.date_envoi, d.date_devis) <= datetime('now', '-7 days')
     ORDER BY jours DESC LIMIT 5`).all(cab);

  const projets = db.prepare(`
    SELECT p.id, p.nom, p.ville, p.type_construction, c.nom AS client_nom, p.updated_at,
           (SELECT COUNT(*) FROM plans WHERE projet_id = p.id) AS nb_plans,
           (SELECT COUNT(*) FROM devis WHERE projet_id = p.id) AS nb_devis
      FROM projets p JOIN clients c ON c.id = p.client_id
     WHERE p.cabinet_id = ? AND p.statut = 'en_cours' ORDER BY p.updated_at DESC, p.id DESC LIMIT 5`).all(cab);
  const { n: projetsEnCours } = db.prepare("SELECT COUNT(*) AS n FROM projets WHERE cabinet_id = ? AND statut = 'en_cours'").get(cab);

  const s = situation(cab);
  res.json({
    mois: {
      encaisse: courant.encaisse, encaisse_precedent: precedent.encaisse,
      facture: courant.facture,
    },
    par_mois: parMois,
    encaisse_12_mois: r2(parMois.reduce((t, m) => t + m.encaisse, 0)),
    a_encaisser: r2(ouvertes.reduce((t, f) => t + f.reste, 0)),
    en_retard: { montant: r2(retards.reduce((t, f) => t + f.reste, 0)), nombre: retards.length,
      factures: retards.slice(0, 5).map((f) => ({ ...f, reste: r2(f.reste), en_retard: true })) },
    devis: {
      en_attente: d.en_attente || 0, montant_en_attente: r2(d.montant_en_attente), brouillons: d.brouillons || 0,
      taux_acceptation: decides ? Math.round((100 * (d.acceptes || 0)) / decides) : null, decides,
      a_relancer: aRelancer,
    },
    projets: { en_cours: projetsEnCours, recents: projets },
    abonnement: { nom: s.abonnement?.nom ?? null, expire: s.expire, restantes: s.restantes, analyses_max: s.analyses_max, date_fin: s.abonnement?.date_fin ?? null },
  });
});

export default router;
