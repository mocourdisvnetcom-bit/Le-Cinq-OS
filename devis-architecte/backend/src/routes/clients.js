import { Router } from 'express';
import { getDb } from '../db/index.js';
import { requireAuth } from '../middleware/auth.js';
import { badRequest, HttpError, notFound } from '../httpError.js';
import { champsTexte, idParam, motifRecherche, update } from '../validation.js';

const router = Router();
router.use(requireAuth);

const CHAMPS = ['nom', 'email', 'telephone', 'adresse', 'ville', 'cin_ice', 'notes'];

function valider(data, creation) {
  if ((creation || 'nom' in data) && !data.nom) throw badRequest('Le nom du client est obligatoire');
  if (data.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) throw badRequest('Email invalide');
  if (data.telephone && !/^[+0-9 ().-]{6,20}$/.test(data.telephone)) throw badRequest('Numéro de téléphone invalide');
}

const trouver = (id, cabinetId) => {
  const c = getDb().prepare(
    `SELECT c.*, (SELECT COUNT(*) FROM projets p WHERE p.client_id = c.id) AS nb_projets
       FROM clients c WHERE c.id = ? AND c.cabinet_id = ?`,
  ).get(id, cabinetId);
  if (!c) throw notFound('Client introuvable');
  return c;
};

router.get('/', (req, res) => {
  const motif = motifRecherche(req.query.q);
  const rows = getDb().prepare(
    `SELECT c.*, (SELECT COUNT(*) FROM projets p WHERE p.client_id = c.id) AS nb_projets
       FROM clients c
      WHERE c.cabinet_id = @cab
        AND (@motif IS NULL OR c.nom LIKE @motif ESCAPE '\\' OR c.email LIKE @motif ESCAPE '\\'
             OR c.telephone LIKE @motif ESCAPE '\\' OR c.ville LIKE @motif ESCAPE '\\' OR c.cin_ice LIKE @motif ESCAPE '\\')
      ORDER BY c.nom COLLATE NOCASE`,
  ).all({ cab: req.cabinetId, motif });
  res.json(rows);
});

router.get('/:id', (req, res) => {
  const client = trouver(idParam(req.params.id), req.cabinetId);
  const projets = getDb().prepare('SELECT id, nom, ville, type_construction, statut, created_at FROM projets WHERE client_id = ? ORDER BY created_at DESC').all(client.id);
  res.json({ ...client, projets });
});

router.post('/', (req, res) => {
  const data = champsTexte(req.body, CHAMPS);
  valider(data, true);
  const id = getDb().prepare(
    `INSERT INTO clients (cabinet_id, ${Object.keys(data).join(', ')}) VALUES (@cab, ${Object.keys(data).map((k) => `@${k}`).join(', ')})`,
  ).run({ ...data, cab: req.cabinetId }).lastInsertRowid;
  res.status(201).json(trouver(id, req.cabinetId));
});

router.put('/:id', (req, res) => {
  const id = idParam(req.params.id);
  trouver(id, req.cabinetId);
  const data = champsTexte(req.body, CHAMPS);
  valider(data, false);
  update(getDb(), 'clients', id, req.cabinetId, data);
  res.json(trouver(id, req.cabinetId));
});

router.delete('/:id', (req, res) => {
  const client = trouver(idParam(req.params.id), req.cabinetId);
  if (client.nb_projets > 0) throw new HttpError(409, `Ce client a ${client.nb_projets} projet(s). Supprimez ou réattribuez-les d’abord.`);
  getDb().prepare('DELETE FROM clients WHERE id = ?').run(client.id);
  res.status(204).end();
});

export default router;
