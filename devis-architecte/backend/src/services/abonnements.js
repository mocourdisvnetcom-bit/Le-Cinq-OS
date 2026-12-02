import { getDb } from '../db/index.js';
import { HttpError } from '../httpError.js';

// Formules proposées (prix HT indicatifs, à ajuster).
// analyses : nombre d'analyses IA par période ; places : nombre d'utilisateurs (null = illimité).
export const FORMULES = {
  essai: { nom: 'Essai gratuit', prix_mensuel: 0, analyses: 10, places: 3, duree_jours: 14, description: '14 jours pour tester, 10 analyses de plans' },
  solo: { nom: 'Solo', prix_mensuel: 290, analyses: 30, places: 1, duree_jours: 30, description: 'Architecte indépendant : 30 analyses par mois' },
  cabinet: { nom: 'Cabinet', prix_mensuel: 690, analyses: 100, places: 10, duree_jours: 30, description: 'Cabinet de 2 à 10 personnes : 100 analyses par mois' },
  entreprise: { nom: 'Entreprise', prix_mensuel: 1490, analyses: null, places: null, duree_jours: 30, description: 'Grandes structures : analyses illimitées' },
};

export function abonnementActuel(cabinetId) {
  return getDb().prepare('SELECT * FROM abonnements WHERE cabinet_id = ? ORDER BY id DESC LIMIT 1').get(cabinetId) || null;
}

const aujourdhui = () => new Date().toISOString().slice(0, 10);

/** Situation de l'abonnement : formule, validité, analyses utilisées sur la période. */
export function situation(cabinetId) {
  const ab = abonnementActuel(cabinetId);
  if (!ab) return { abonnement: null, expire: true, analyses_utilisees: 0, analyses_max: 0, restantes: 0 };
  const expire = ab.statut !== 'actif' || (ab.date_fin && ab.date_fin < aujourdhui());
  // Période : depuis le début de l'abonnement en cours
  const { n } = getDb().prepare('SELECT COUNT(*) AS n FROM analyses_log WHERE cabinet_id = ? AND date(created_at) >= ?').get(cabinetId, ab.date_debut);
  const max = ab.analyses_max;
  return {
    abonnement: { ...ab, nom: FORMULES[ab.formule]?.nom ?? ab.formule },
    expire: Boolean(expire),
    analyses_utilisees: n,
    analyses_max: max,
    restantes: max == null ? null : Math.max(0, max - n),
  };
}

/** Bloque l'action si l'abonnement est expiré ou (pour l'analyse) si le quota est atteint. */
export function verifierDroits(cabinetId, { analyse = false } = {}) {
  const s = situation(cabinetId);
  if (s.expire) throw new HttpError(402, 'Votre abonnement a expiré. Choisissez une formule dans « Abonnement » pour continuer.');
  if (analyse && s.restantes === 0) {
    throw new HttpError(402, `Quota atteint : ${s.analyses_max} analyses utilisées sur cette période. Passez à une formule supérieure dans « Abonnement ».`);
  }
  return s;
}

export function enregistrerAnalyse(cabinetId, planId) {
  getDb().prepare('INSERT INTO analyses_log (cabinet_id, plan_id) VALUES (?, ?)').run(cabinetId, planId);
}

/** Change de formule (paiement en ligne non intégré : activation immédiate, facturation à part). */
export function changerFormule(cabinetId, formule) {
  const f = FORMULES[formule];
  if (!f || formule === 'essai') throw new HttpError(400, 'Formule invalide');
  const db = getDb();
  db.transaction(() => {
    db.prepare("UPDATE abonnements SET statut = 'annule' WHERE cabinet_id = ? AND statut = 'actif'").run(cabinetId);
    db.prepare(
      `INSERT INTO abonnements (cabinet_id, formule, statut, prix_mensuel, analyses_max, date_debut, date_fin)
       VALUES (?, ?, 'actif', ?, ?, date('now'), date('now', ?))`,
    ).run(cabinetId, formule, f.prix_mensuel, f.analyses, `+${f.duree_jours} days`);
  })();
  return situation(cabinetId);
}

/** Places utilisateurs : membres actifs + invitations en attente, comparés à la formule. */
export function places(cabinetId) {
  const db = getDb();
  const ab = abonnementActuel(cabinetId);
  const max = ab ? (FORMULES[ab.formule]?.places ?? null) : 1;
  const { membres } = db.prepare('SELECT COUNT(*) AS membres FROM users WHERE cabinet_id = ?').get(cabinetId);
  const { attente } = db.prepare(
    "SELECT COUNT(*) AS attente FROM invitations WHERE cabinet_id = ? AND accepted_at IS NULL AND expires_at > datetime('now')",
  ).get(cabinetId);
  return { max, utilisees: membres + attente, membres, attente };
}
