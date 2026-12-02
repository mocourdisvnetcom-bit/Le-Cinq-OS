import { Router } from 'express';
import { getDb } from '../db/index.js';
import { requireAuth } from '../middleware/auth.js';
import { requireAdmin } from '../middleware/admin.js';
import { badRequest, notFound } from '../httpError.js';
import { VILLES } from '../db/materiauxDefaut.js';
import { materiauxPourVille } from '../services/prix.js';

const router = Router();
router.use(requireAuth);

router.get('/villes', (_req, res) => res.json(Object.keys(VILLES)));

router.get('/', (req, res) => res.json(materiauxPourVille(req.cabinetId, String(req.query.ville || ''))));

// Prix personnalisé du cabinet pour un matériau dans une ville (prix null = revenir au prix par défaut)
router.put('/:code', requireAdmin, (req, res) => {
  const db = getDb();
  const ville = String(req.body?.ville || '');
  if (!VILLES[ville]) throw badRequest('Ville inconnue');
  const def = db.prepare('SELECT * FROM materiaux WHERE cabinet_id IS NULL AND code = ? AND ville = ?').get(req.params.code, ville);
  if (!def) throw notFound('Matériau introuvable');
  if (req.body.prix === null || req.body.prix === '') {
    db.prepare('DELETE FROM materiaux WHERE cabinet_id = ? AND code = ? AND ville = ?').run(req.cabinetId, def.code, ville);
  } else {
    const prix = Number(req.body.prix);
    if (!Number.isFinite(prix) || prix < 0) throw badRequest('Prix invalide');
    db.prepare(
      `INSERT INTO materiaux (cabinet_id, code, categorie, nom, unite, prix, ville) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (IFNULL(cabinet_id, 0), code, ville) DO UPDATE SET prix = excluded.prix, updated_at = datetime('now')`,
    ).run(req.cabinetId, def.code, def.categorie, def.nom, def.unite, Math.round(prix * 100) / 100, ville);
  }
  res.json(materiauxPourVille(req.cabinetId, ville).find((m) => m.code === def.code));
});

export default router;
