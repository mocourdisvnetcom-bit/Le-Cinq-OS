import { Router } from 'express';
import { getDb } from '../db/index.js';
import { requireAuth } from '../middleware/auth.js';
import { badRequest, HttpError, notFound } from '../httpError.js';
import { idParam, motifRecherche } from '../validation.js';
import { genererPdfFacture } from '../services/pdfDevis.js';

const r2 = (n) => Math.round(n * 100) / 100;
const MODES = ['virement', 'cheque', 'especes', 'effet', 'carte'];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const SELECT = `
  SELECT f.*, d.numero AS devis_numero, d.projet_id, p.nom AS projet_nom, p.ville AS projet_ville,
         p.type_construction, p.adresse AS projet_adresse,
         COALESCE((SELECT SUM(montant) FROM paiements pa WHERE pa.facture_id = f.id), 0) AS total_paye,
         (f.statut = 'emise' AND f.date_echeance < date('now')) AS en_retard
    FROM factures f JOIN devis d ON d.id = f.devis_id JOIN projets p ON p.id = d.projet_id`;

const enrichir = (f) => ({ ...f, total_paye: r2(f.total_paye), reste: f.statut === 'annulee' ? 0 : r2(Math.max(0, f.total_ttc - f.total_paye)), en_retard: Boolean(f.en_retard) });

export function lireFacture(id, cabinetId) {
  const db = getDb();
  const f = db.prepare(`${SELECT} WHERE f.id = ? AND f.cabinet_id = ?`).get(id, cabinetId);
  if (!f) throw notFound('Facture introuvable');
  return {
    ...enrichir(f),
    lignes: db.prepare('SELECT * FROM lignes_factures WHERE facture_id = ? ORDER BY ordre, id').all(f.id),
    paiements: db.prepare('SELECT * FROM paiements WHERE facture_id = ? ORDER BY date_paiement, id').all(f.id),
  };
}

/** Pourcentage du devis déjà facturé (factures non annulées). */
export function pourcentageFacture(devisId) {
  return getDb().prepare("SELECT COALESCE(SUM(pourcentage), 0) AS p FROM factures WHERE devis_id = ? AND statut != 'annulee'").get(devisId).p;
}

/** Création d'une facture à partir d'un devis accepté (appelée par routes/devis.js). */
export function creerFacture(devis, cabinetId, { type, pourcentage, echeance_jours: echeance }) {
  if (devis.statut !== 'accepte') throw new HttpError(409, 'Seul un devis accepté peut être facturé');
  const deja = pourcentageFacture(devis.id);
  const restant = r2(100 - deja);
  if (restant <= 0) throw new HttpError(409, 'Ce devis est déjà entièrement facturé');
  const jours = echeance === undefined ? 30 : Math.round(Number(echeance));
  if (!(jours >= 0 && jours <= 365)) throw badRequest('Échéance invalide (0 à 365 jours)');

  let pct; let lignes;
  if (type === 'totale') {
    if (deja > 0) throw new HttpError(409, 'Des acomptes existent déjà : facturez le solde en acompte du pourcentage restant');
    pct = 100;
    lignes = devis.lignes.map((l, i) => ({ lot: l.lot, designation: l.designation, unite: l.unite, quantite: l.quantite, prix_unitaire: l.prix_unitaire, total: l.total, ordre: i }));
  } else if (type === 'acompte') {
    pct = r2(Number(pourcentage));
    if (!(pct > 0 && pct <= restant + 1e-9)) throw badRequest(`Pourcentage invalide : il reste ${restant} % à facturer`);
    const solde = Math.abs(pct - restant) < 1e-9 && deja > 0;
    const montant = r2((devis.total_ht * pct) / 100);
    lignes = [{
      lot: 'Facturation',
      designation: `${solde ? 'Solde' : 'Acompte'} de ${String(pct).replace('.', ',')} % sur le devis ${devis.numero} — ${devis.projet_nom}`,
      unite: 'forfait', quantite: 1, prix_unitaire: montant, total: montant, ordre: 0,
    }];
  } else {
    throw badRequest('Type de facture invalide (totale ou acompte)');
  }

  const ht = r2(lignes.reduce((s, l) => s + l.total, 0));
  const tva = r2((ht * devis.taux_tva) / 100);
  const db = getDb();
  return db.transaction(() => {
    const annee = new Date().getFullYear();
    const { n } = db.prepare("SELECT COALESCE(MAX(CAST(substr(numero, 8) AS INTEGER)), 0) AS n FROM factures WHERE cabinet_id = ? AND numero LIKE ?").get(cabinetId, `F-${annee}-%`);
    const id = db.prepare(
      `INSERT INTO factures (cabinet_id, devis_id, numero, type, pourcentage, date_echeance, client_nom, client_adresse, client_ice, taux_tva, total_ht, total_tva, total_ttc)
       VALUES (?, ?, ?, ?, ?, date('now', ?), ?, ?, ?, ?, ?, ?, ?)`,
    ).run(cabinetId, devis.id, `F-${annee}-${String(n + 1).padStart(4, '0')}`, type, pct, `+${jours} days`,
      devis.client_nom, [devis.client_adresse, devis.client_ville].filter(Boolean).join(', ') || null, devis.client_cin_ice,
      devis.taux_tva, ht, tva, r2(ht + tva)).lastInsertRowid;
    const ins = db.prepare('INSERT INTO lignes_factures (facture_id, lot, designation, unite, quantite, prix_unitaire, total, ordre) VALUES (@f, @lot, @designation, @unite, @quantite, @prix_unitaire, @total, @ordre)');
    for (const l of lignes) ins.run({ f: id, ...l });
    return id;
  })();
}

const router = Router();
router.use(requireAuth);

router.get('/', (req, res) => {
  const statut = ['emise', 'payee', 'annulee', 'retard'].includes(req.query.statut) ? req.query.statut : null;
  const rows = getDb().prepare(
    `${SELECT}
      WHERE f.cabinet_id = @cab
        AND (@motif IS NULL OR f.numero LIKE @motif ESCAPE '\\' OR f.client_nom LIKE @motif ESCAPE '\\' OR p.nom LIKE @motif ESCAPE '\\')
        AND (@statut IS NULL OR (@statut = 'retard' AND f.statut = 'emise' AND f.date_echeance < date('now')) OR f.statut = @statut)
        AND (@devis IS NULL OR f.devis_id = @devis)
      ORDER BY f.id DESC`,
  ).all({ cab: req.cabinetId, motif: motifRecherche(req.query.q), statut, devis: req.query.devis_id ? idParam(req.query.devis_id) : null }).map(enrichir);
  const actives = rows.filter((f) => f.statut !== 'annulee');
  res.json({
    factures: rows,
    resume: {
      facture_ttc: r2(actives.reduce((s, f) => s + f.total_ttc, 0)),
      encaisse: r2(actives.reduce((s, f) => s + f.total_paye, 0)),
      a_encaisser: r2(actives.reduce((s, f) => s + f.reste, 0)),
      en_retard: r2(actives.filter((f) => f.en_retard).reduce((s, f) => s + f.reste, 0)),
    },
  });
});

router.get('/:id', (req, res) => res.json(lireFacture(idParam(req.params.id), req.cabinetId)));

function majStatut(id) {
  const db = getDb();
  const f = db.prepare('SELECT total_ttc, statut, (SELECT COALESCE(SUM(montant), 0) FROM paiements WHERE facture_id = factures.id) AS paye FROM factures WHERE id = ?').get(id);
  if (f.statut === 'annulee') return;
  db.prepare('UPDATE factures SET statut = ? WHERE id = ?').run(f.paye >= f.total_ttc - 0.005 ? 'payee' : 'emise', id);
}

router.post('/:id/paiements', (req, res) => {
  const f = lireFacture(idParam(req.params.id), req.cabinetId);
  if (f.statut === 'annulee') throw new HttpError(409, 'Facture annulée');
  const b = req.body || {};
  const montant = r2(Number(b.montant));
  if (!(montant > 0)) throw badRequest('Montant invalide');
  if (montant > f.reste + 0.005) throw badRequest(`Le montant dépasse le reste à payer (${f.reste} DH)`);
  if (!MODES.includes(b.mode)) throw badRequest('Mode de paiement invalide');
  const datePaiement = b.date_paiement || new Date().toISOString().slice(0, 10);
  if (!DATE_RE.test(datePaiement)) throw badRequest('Date invalide');
  getDb().prepare('INSERT INTO paiements (facture_id, date_paiement, montant, mode, reference) VALUES (?, ?, ?, ?, ?)')
    .run(f.id, datePaiement, montant, b.mode, b.reference ? String(b.reference).trim().slice(0, 100) : null);
  majStatut(f.id);
  res.status(201).json(lireFacture(f.id, req.cabinetId));
});

router.delete('/:id/paiements/:pid', (req, res) => {
  const f = lireFacture(idParam(req.params.id), req.cabinetId);
  const r = getDb().prepare('DELETE FROM paiements WHERE id = ? AND facture_id = ?').run(idParam(req.params.pid), f.id);
  if (!r.changes) throw notFound('Paiement introuvable');
  majStatut(f.id);
  res.json(lireFacture(f.id, req.cabinetId));
});

router.post('/:id/annuler', (req, res) => {
  const f = lireFacture(idParam(req.params.id), req.cabinetId);
  if (f.statut === 'annulee') throw new HttpError(409, 'Facture déjà annulée');
  if (f.paiements.length) throw new HttpError(409, 'Supprimez d’abord les paiements enregistrés sur cette facture');
  getDb().prepare("UPDATE factures SET statut = 'annulee', annulee_le = datetime('now') WHERE id = ?").run(f.id);
  res.json(lireFacture(f.id, req.cabinetId));
});

router.get('/:id/pdf', async (req, res) => {
  const f = lireFacture(idParam(req.params.id), req.cabinetId);
  const cabinet = getDb().prepare('SELECT * FROM cabinets WHERE id = ?').get(req.cabinetId);
  const pdf = await genererPdfFacture(f, cabinet);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${f.numero}.pdf"`);
  res.send(pdf);
});

export default router;
