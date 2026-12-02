import { Router } from 'express';
import { getDb } from '../db/index.js';
import { requireAuth } from '../middleware/auth.js';
import { config } from '../config.js';
import { notFound } from '../httpError.js';
import { idParam } from '../validation.js';
import { envoyerStocke, sha256Fichier, supprimerStocke, uploadUnique } from '../services/fichiers.js';
import { trouverProjet } from './projets.js';

export const PLAN_TYPES = ['application/pdf', 'image/jpeg', 'image/png'];
const COLONNES = 'id, projet_id, nom_original, mime_type, taille, analyse_statut, analyse_json, analyse_erreur, analyse_date, created_at';

export function formaterPlan(p) {
  if (!p) return p;
  const { analyse_json: json, ...reste } = p;
  return { ...reste, analyse: json ? JSON.parse(json) : null };
}

/** Plan appartenant au cabinet, ou 404. */
export function trouverPlan(id, cabinetId, colonnes = COLONNES) {
  const plan = getDb().prepare(
    `SELECT ${colonnes.split(',').map((c) => `pl.${c.trim()}`).join(', ')}
       FROM plans pl JOIN projets p ON p.id = pl.projet_id
      WHERE pl.id = ? AND p.cabinet_id = ?`,
  ).get(id, cabinetId);
  if (!plan) throw notFound('Plan introuvable');
  return plan;
}

// Routes imbriquées : /api/projets/:projetId/plans
export const plansDuProjet = Router({ mergeParams: true });
plansDuProjet.use(requireAuth);

plansDuProjet.get('/', (req, res) => {
  const projet = trouverProjet(idParam(req.params.projetId), req.cabinetId);
  const rows = getDb().prepare(`SELECT ${COLONNES} FROM plans WHERE projet_id = ? ORDER BY created_at DESC, id DESC`).all(projet.id);
  res.json(rows.map(formaterPlan));
});

plansDuProjet.post(
  '/',
  (req, _res, next) => { trouverProjet(idParam(req.params.projetId), req.cabinetId); next(); },
  uploadUnique({ sousDossier: 'plans', champ: 'plan', types: PLAN_TYPES, maxBytes: config.maxUploadBytes }),
  (req, res) => {
    const db = getDb();
    const projetId = Number(req.params.projetId);
    const f = req.file;
    const nomOriginal = Buffer.from(f.originalname, 'latin1').toString('utf8').replace(/[\\/\0]/g, '_').slice(0, 200);
    const id = db.prepare(
      'INSERT INTO plans (projet_id, fichier, nom_original, mime_type, taille, sha256) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(projetId, f.filename, nomOriginal, f.mimetype, f.size, sha256Fichier(f.path)).lastInsertRowid;
    db.prepare("UPDATE projets SET updated_at = datetime('now') WHERE id = ?").run(projetId);
    res.status(201).json(formaterPlan(trouverPlan(id, req.cabinetId)));
  },
);

// Routes directes : /api/plans/:id
export const plans = Router();
plans.use(requireAuth);

plans.get('/:id', (req, res) => res.json(formaterPlan(trouverPlan(idParam(req.params.id), req.cabinetId))));

plans.get('/:id/fichier', (req, res) => {
  const p = trouverPlan(idParam(req.params.id), req.cabinetId, 'fichier, mime_type, nom_original');
  envoyerStocke(res, 'plans', p.fichier, p.mime_type, p.nom_original);
});

plans.delete('/:id', (req, res) => {
  const p = trouverPlan(idParam(req.params.id), req.cabinetId, 'id, fichier');
  getDb().prepare('DELETE FROM plans WHERE id = ?').run(p.id);
  supprimerStocke('plans', p.fichier);
  res.status(204).end();
});
