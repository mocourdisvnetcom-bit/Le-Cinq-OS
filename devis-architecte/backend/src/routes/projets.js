import { Router } from 'express';
import { getDb } from '../db/index.js';
import { requireAuth } from '../middleware/auth.js';
import { badRequest, notFound } from '../httpError.js';
import { champsTexte, idParam, motifRecherche, update } from '../validation.js';
import { supprimerStocke } from '../services/fichiers.js';

const router = Router();
router.use(requireAuth);

export const TYPES = ['villa', 'immeuble', 'local_commercial'];
const STATUTS = ['en_cours', 'termine', 'archive'];
const CHAMPS = ['nom', 'ville', 'type_construction', 'adresse', 'description', 'statut'];

const SELECT = `
  SELECT p.*, c.nom AS client_nom,
         (SELECT COUNT(*) FROM plans pl WHERE pl.projet_id = p.id) AS nb_plans
    FROM projets p JOIN clients c ON c.id = p.client_id`;

function lireCorps(req, creation) {
  const data = champsTexte(req.body, CHAMPS);
  if (req.body?.client_id !== undefined) data.client_id = idParam(req.body.client_id);
  if (req.body?.surface_terrain !== undefined) {
    const s = req.body.surface_terrain === '' || req.body.surface_terrain === null ? null : Number(req.body.surface_terrain);
    if (s !== null && !(s > 0)) throw badRequest('Surface du terrain invalide');
    data.surface_terrain = s;
  }
  if ((creation || 'nom' in data) && !data.nom) throw badRequest('Le nom du projet est obligatoire');
  if ((creation || 'ville' in data) && !data.ville) throw badRequest('La ville est obligatoire');
  if ((creation || 'type_construction' in data) && !TYPES.includes(data.type_construction)) {
    throw badRequest('Type de construction invalide (villa, immeuble ou local commercial)');
  }
  if (creation && !data.client_id) throw badRequest('Le client est obligatoire');
  if ('statut' in data && !STATUTS.includes(data.statut)) throw badRequest('Statut invalide');
  if (data.client_id && !getDb().prepare('SELECT 1 FROM clients WHERE id = ? AND cabinet_id = ?').get(data.client_id, req.cabinetId)) {
    throw badRequest('Client introuvable');
  }
  return data;
}

export function trouverProjet(id, cabinetId) {
  const p = getDb().prepare(`${SELECT} WHERE p.id = ? AND p.cabinet_id = ?`).get(id, cabinetId);
  if (!p) throw notFound('Projet introuvable');
  return p;
}

router.get('/', (req, res) => {
  const params = {
    cab: req.cabinetId,
    motif: motifRecherche(req.query.q),
    type: TYPES.includes(req.query.type) ? req.query.type : null,
    ville: req.query.ville ? String(req.query.ville) : null,
    client: req.query.client_id ? idParam(req.query.client_id) : null,
  };
  const rows = getDb().prepare(
    `${SELECT}
      WHERE p.cabinet_id = @cab
        AND (@motif IS NULL OR p.nom LIKE @motif ESCAPE '\\' OR p.ville LIKE @motif ESCAPE '\\'
             OR c.nom LIKE @motif ESCAPE '\\' OR p.adresse LIKE @motif ESCAPE '\\')
        AND (@type IS NULL OR p.type_construction = @type)
        AND (@ville IS NULL OR p.ville = @ville)
        AND (@client IS NULL OR p.client_id = @client)
      ORDER BY p.updated_at DESC, p.id DESC`,
  ).all(params);
  res.json(rows);
});

router.get('/:id', (req, res) => res.json(trouverProjet(idParam(req.params.id), req.cabinetId)));

router.post('/', (req, res) => {
  const data = lireCorps(req, true);
  const cols = Object.keys(data);
  const id = getDb().prepare(
    `INSERT INTO projets (cabinet_id, ${cols.join(', ')}) VALUES (@cab, ${cols.map((k) => `@${k}`).join(', ')})`,
  ).run({ ...data, cab: req.cabinetId }).lastInsertRowid;
  res.status(201).json(trouverProjet(id, req.cabinetId));
});

router.put('/:id', (req, res) => {
  const id = idParam(req.params.id);
  trouverProjet(id, req.cabinetId);
  update(getDb(), 'projets', id, req.cabinetId, lireCorps(req, false));
  res.json(trouverProjet(id, req.cabinetId));
});

router.delete('/:id', (req, res) => {
  const projet = trouverProjet(idParam(req.params.id), req.cabinetId);
  const db = getDb();
  const fichiers = db.prepare('SELECT fichier FROM plans WHERE projet_id = ?').all(projet.id);
  db.prepare('DELETE FROM projets WHERE id = ?').run(projet.id);
  for (const f of fichiers) supprimerStocke('plans', f.fichier);
  res.status(204).end();
});

export default router;
