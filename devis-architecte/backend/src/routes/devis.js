import { Router } from 'express';
import { getDb } from '../db/index.js';
import { requireAuth } from '../middleware/auth.js';
import { badRequest, HttpError, notFound } from '../httpError.js';
import { idParam } from '../validation.js';
import { arrondiQuantite, calculerQuantites } from '../services/metre.js';
import { materiauxPourVille, villeTarif } from '../services/prix.js';
import { genererPdfDevis } from '../services/pdfDevis.js';
import { trouverPlan } from './plans.js';
import { verifierDroits } from '../services/abonnements.js';
import { trouverProjet } from './projets.js';

const r2 = (n) => Math.round(n * 100) / 100;
const STATUTS = ['brouillon', 'envoye', 'accepte', 'refuse'];

/** Quantités chiffrées d'un plan analysé. */
export function chiffrerPlan(cabinetId, planId, niveaux) {
  const plan = trouverPlan(planId, cabinetId, 'id, projet_id, analyse_json');
  if (!plan.analyse_json) throw badRequest('Analysez le plan avant de calculer les quantités');
  const projet = trouverProjet(plan.projet_id, cabinetId);
  const { hypotheses, lignes } = calculerQuantites(JSON.parse(plan.analyse_json), { type_construction: projet.type_construction, niveaux });
  const prix = new Map(materiauxPourVille(cabinetId, projet.ville).map((m) => [m.code, m]));
  const chiffrees = lignes.map((l, i) => {
    const m = prix.get(l.code);
    const quantite = arrondiQuantite(l.quantite, m.unite);
    return { ordre: i, lot: l.lot, materiau_id: m.id, code: l.code, designation: m.nom, unite: m.unite, quantite, prix_unitaire: m.prix, total: r2(quantite * m.prix), detail: l.detail };
  });
  const total_ht = r2(chiffrees.reduce((s, l) => s + l.total, 0));
  return { projet, plan, hypotheses: { ...hypotheses, ville_tarif: villeTarif(projet.ville) }, lignes: chiffrees, total_ht };
}

export const quantites = Router();
quantites.use(requireAuth);
quantites.get('/:id/quantites', (req, res) => {
  const { hypotheses, lignes, total_ht } = chiffrerPlan(req.cabinetId, idParam(req.params.id), req.query.niveaux);
  res.json({ hypotheses, lignes, total_ht });
});

const router = Router();
router.use(requireAuth);

function lireDevis(id, cabinetId) {
  const db = getDb();
  const d = db.prepare(
    `SELECT d.*, p.nom AS projet_nom, p.ville AS projet_ville, p.type_construction, p.adresse AS projet_adresse,
            c.nom AS client_nom, c.adresse AS client_adresse, c.ville AS client_ville, c.telephone AS client_telephone,
            c.email AS client_email, c.cin_ice AS client_cin_ice
       FROM devis d JOIN projets p ON p.id = d.projet_id JOIN clients c ON c.id = p.client_id
      WHERE d.id = ? AND d.cabinet_id = ?`,
  ).get(id, cabinetId);
  if (!d) throw notFound('Devis introuvable');
  d.lignes = db.prepare('SELECT * FROM lignes_devis WHERE devis_id = ? ORDER BY ordre, id').all(d.id);
  return d;
}

function enregistrerLignes(db, devisId, lignes, tauxTva) {
  db.prepare('DELETE FROM lignes_devis WHERE devis_id = ?').run(devisId);
  const ins = db.prepare(
    `INSERT INTO lignes_devis (devis_id, materiau_id, lot, designation, unite, quantite, prix_unitaire, total, ordre)
     VALUES (@devis_id, @materiau_id, @lot, @designation, @unite, @quantite, @prix_unitaire, @total, @ordre)`,
  );
  let ht = 0;
  lignes.forEach((l, i) => {
    const quantite = Number(l.quantite); const pu = Number(l.prix_unitaire);
    if (!String(l.designation || '').trim()) throw badRequest(`Ligne ${i + 1} : désignation manquante`);
    if (!Number.isFinite(quantite) || quantite < 0 || !Number.isFinite(pu) || pu < 0) throw badRequest(`Ligne ${i + 1} : quantité ou prix invalide`);
    const total = r2(quantite * pu);
    ht += total;
    ins.run({
      devis_id: devisId, materiau_id: l.materiau_id ?? null, lot: l.lot ? String(l.lot).slice(0, 60) : null,
      designation: String(l.designation).trim().slice(0, 300), unite: String(l.unite || 'u').slice(0, 10),
      quantite, prix_unitaire: pu, total, ordre: i,
    });
  });
  ht = r2(ht);
  const tva = r2((ht * tauxTva) / 100);
  db.prepare("UPDATE devis SET total_ht = ?, total_tva = ?, total_ttc = ?, updated_at = datetime('now') WHERE id = ?").run(ht, tva, r2(ht + tva), devisId);
}

router.get('/', (req, res) => {
  const projet = req.query.projet_id ? idParam(req.query.projet_id) : null;
  res.json(getDb().prepare(
    `SELECT d.id, d.numero, d.date_devis, d.statut, d.total_ht, d.total_ttc, d.projet_id, p.nom AS projet_nom, c.nom AS client_nom
       FROM devis d JOIN projets p ON p.id = d.projet_id JOIN clients c ON c.id = p.client_id
      WHERE d.cabinet_id = @cab AND (@projet IS NULL OR d.projet_id = @projet)
      ORDER BY d.id DESC`,
  ).all({ cab: req.cabinetId, projet }));
});

// Création d'un devis à partir d'un plan analysé
router.post('/', (req, res) => {
  verifierDroits(req.cabinetId);
  const planId = idParam(req.body?.plan_id);
  const { projet, lignes } = chiffrerPlan(req.cabinetId, planId, req.body?.niveaux);
  const db = getDb();
  const id = db.transaction(() => {
    const annee = new Date().getFullYear();
    const { n } = db.prepare("SELECT COALESCE(MAX(CAST(substr(numero, 8) AS INTEGER)), 0) AS n FROM devis WHERE cabinet_id = ? AND numero LIKE ?").get(req.cabinetId, `D-${annee}-%`);
    const numero = `D-${annee}-${String(n + 1).padStart(4, '0')}`;
    const devisId = db.prepare('INSERT INTO devis (cabinet_id, projet_id, plan_id, numero, notes) VALUES (?, ?, ?, ?, ?)')
      .run(req.cabinetId, projet.id, planId, numero,
        'Quantités estimées à partir du plan et de ratios courants ; prix HT indicatifs à confirmer auprès des fournisseurs.').lastInsertRowid;
    enregistrerLignes(db, devisId, lignes, 20);
    return devisId;
  })();
  res.status(201).json(lireDevis(id, req.cabinetId));
});

router.get('/:id', (req, res) => res.json(lireDevis(idParam(req.params.id), req.cabinetId)));

router.put('/:id', (req, res) => {
  const d = lireDevis(idParam(req.params.id), req.cabinetId);
  const db = getDb();
  const b = req.body || {};
  if (b.statut !== undefined && !STATUTS.includes(b.statut)) throw badRequest('Statut invalide');
  const tva = b.taux_tva !== undefined ? Number(b.taux_tva) : d.taux_tva;
  if (!Number.isFinite(tva) || tva < 0 || tva > 100) throw badRequest('Taux de TVA invalide');
  const validite = b.validite_jours !== undefined ? Math.round(Number(b.validite_jours)) : d.validite_jours;
  if (!(validite > 0)) throw badRequest('Validité invalide');
  db.transaction(() => {
    db.prepare('UPDATE devis SET statut = ?, taux_tva = ?, notes = ?, validite_jours = ? WHERE id = ?')
      .run(b.statut ?? d.statut, tva, b.notes !== undefined ? String(b.notes || '').slice(0, 2000) : d.notes, validite, d.id);
    if (b.lignes !== undefined) {
      if (!Array.isArray(b.lignes)) throw badRequest('Lignes invalides');
      enregistrerLignes(db, d.id, b.lignes, tva);
    } else {
      enregistrerLignes(db, d.id, d.lignes, tva);
    }
  })();
  res.json(lireDevis(d.id, req.cabinetId));
});

router.delete('/:id', (req, res) => {
  const d = lireDevis(idParam(req.params.id), req.cabinetId);
  if (d.statut === 'accepte') throw new HttpError(409, 'Un devis accepté ne peut pas être supprimé');
  getDb().prepare('DELETE FROM devis WHERE id = ?').run(d.id);
  res.status(204).end();
});

router.get('/:id/pdf', async (req, res) => {
  const d = lireDevis(idParam(req.params.id), req.cabinetId);
  const cabinet = getDb().prepare('SELECT * FROM cabinets WHERE id = ?').get(req.cabinetId);
  const pdf = await genererPdfDevis(d, cabinet);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${d.numero}.pdf"`);
  res.send(pdf);
});

export default router;
