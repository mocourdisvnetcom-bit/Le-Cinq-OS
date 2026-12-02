import fs from 'node:fs';
import { Router } from 'express';
import { getDb } from '../db/index.js';
import { requireAuth } from '../middleware/auth.js';
import { config } from '../config.js';
import { HttpError, notFound } from '../httpError.js';
import { idParam } from '../validation.js';
import { cheminStocke, envoyerStocke, sha256Fichier, supprimerStocke, uploadUnique } from '../services/fichiers.js';
import { analyserPlan, normaliserAnalyse } from '../services/analysePlan.js';
import { enregistrerAnalyse, verifierDroits } from '../services/abonnements.js';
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

// --- Analyse IA (étape 6) -------------------------------------------------
plans.post('/:id/analyse', async (req, res) => {
  const db = getDb();
  const plan = trouverPlan(idParam(req.params.id), req.cabinetId, 'id, projet_id, fichier, mime_type, analyse_statut');
  verifierDroits(req.cabinetId, { analyse: true });
  // verrou : une seule analyse à la fois par plan (une analyse bloquée depuis plus de 10 min est ignorée)
  const verrou = db.prepare(
    `UPDATE plans SET analyse_statut = 'en_cours', analyse_erreur = NULL, analyse_date = datetime('now')
      WHERE id = ? AND (analyse_statut != 'en_cours' OR analyse_date < datetime('now', '-10 minutes'))`,
  ).run(plan.id);
  if (!verrou.changes) throw new HttpError(409, 'Une analyse est déjà en cours pour ce plan');

  const projet = trouverProjet(plan.projet_id, req.cabinetId);
  try {
    const buffer = fs.readFileSync(cheminStocke('plans', plan.fichier));
    const analyse = await analyserPlan({ buffer, mime: plan.mime_type, projet });
    db.prepare("UPDATE plans SET analyse_statut = 'terminee', analyse_json = ?, analyse_date = datetime('now') WHERE id = ?")
      .run(JSON.stringify({ ...analyse, analyse_le: new Date().toISOString() }), plan.id);
    enregistrerAnalyse(req.cabinetId, plan.id); // seules les analyses réussies sont décomptées
  } catch (e) {
    db.prepare("UPDATE plans SET analyse_statut = 'erreur', analyse_erreur = ? WHERE id = ?")
      .run(e instanceof HttpError ? e.message : 'Erreur inattendue pendant l’analyse', plan.id);
    throw e;
  }
  res.json(formaterPlan(trouverPlan(plan.id, req.cabinetId)));
});

// Enregistre les corrections de l'utilisateur
plans.put('/:id/analyse', (req, res) => {
  const plan = trouverPlan(idParam(req.params.id), req.cabinetId, 'id, analyse_json');
  const precedente = plan.analyse_json ? JSON.parse(plan.analyse_json) : {};
  const corrigee = {
    ...normaliserAnalyse(req.body),
    source: 'corrigee',
    modele: precedente.modele ?? null,
    analyse_le: precedente.analyse_le ?? null,
    corrige_le: new Date().toISOString(),
  };
  getDb().prepare("UPDATE plans SET analyse_statut = 'terminee', analyse_erreur = NULL, analyse_json = ? WHERE id = ?")
    .run(JSON.stringify(corrigee), plan.id);
  res.json(formaterPlan(trouverPlan(plan.id, req.cabinetId)));
});
