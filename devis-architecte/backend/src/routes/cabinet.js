import { Router } from 'express';
import { getDb } from '../db/index.js';
import { requireAuth } from '../middleware/auth.js';
import { requireAdmin } from '../middleware/admin.js';
import { badRequest, notFound } from '../httpError.js';
import { situation } from '../services/abonnements.js';
import { envoyerStocke, supprimerStocke, uploadUnique } from '../services/fichiers.js';

const router = Router();
router.use(requireAuth);

const CHAMPS = ['nom', 'adresse', 'telephone', 'ville', 'ice', 'email', 'identifiant_fiscal', 'rc', 'patente', 'rib'];
const LOGO_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

const lire = (id) => {
  const db = getDb();
  const cabinet = db.prepare('SELECT * FROM cabinets WHERE id = ?').get(id);
  const s = situation(id);
  const abonnement = s.abonnement && { ...s.abonnement, expire: s.expire, analyses_utilisees: s.analyses_utilisees, restantes: s.restantes };
  return { ...cabinet, has_logo: Boolean(cabinet.logo), abonnement };
};

router.get('/', (req, res) => res.json(lire(req.cabinetId)));

router.put('/', requireAdmin, (req, res) => {
  const data = {};
  for (const c of CHAMPS) if (req.body?.[c] !== undefined) data[c] = req.body[c] === null ? null : String(req.body[c]).trim();
  if ('nom' in data && !data.nom) throw badRequest('Le nom du cabinet est obligatoire');
  if (data.telephone && !/^[+0-9 ().-]{6,20}$/.test(data.telephone)) throw badRequest('Numéro de téléphone invalide');
  const cols = Object.keys(data);
  if (cols.length) {
    getDb().prepare(`UPDATE cabinets SET ${cols.map((c) => `${c} = @${c}`).join(', ')}, updated_at = datetime('now') WHERE id = @id`)
      .run({ ...data, id: req.cabinetId });
  }
  res.json(lire(req.cabinetId));
});

router.post('/logo', requireAdmin, uploadUnique({ sousDossier: 'logos', champ: 'logo', types: LOGO_TYPES, maxBytes: 2 * 1024 * 1024 }), (req, res) => {
  const db = getDb();
  const ancien = db.prepare('SELECT logo FROM cabinets WHERE id = ?').get(req.cabinetId).logo;
  db.prepare("UPDATE cabinets SET logo = ?, updated_at = datetime('now') WHERE id = ?").run(req.file.filename, req.cabinetId);
  supprimerStocke('logos', ancien);
  res.json(lire(req.cabinetId));
});

router.get('/logo', (req, res) => {
  const { logo } = getDb().prepare('SELECT logo FROM cabinets WHERE id = ?').get(req.cabinetId);
  if (!logo) throw notFound('Aucun logo');
  const ext = logo.split('.').pop();
  const mime = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' }[ext];
  envoyerStocke(res, 'logos', logo, mime);
});

router.delete('/logo', requireAdmin, (req, res) => {
  const db = getDb();
  const { logo } = db.prepare('SELECT logo FROM cabinets WHERE id = ?').get(req.cabinetId);
  db.prepare("UPDATE cabinets SET logo = NULL, updated_at = datetime('now') WHERE id = ?").run(req.cabinetId);
  supprimerStocke('logos', logo);
  res.json(lire(req.cabinetId));
});

export default router;
