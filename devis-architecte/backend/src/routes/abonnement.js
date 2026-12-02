import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { HttpError } from '../httpError.js';
import { changerFormule, FORMULES, places, situation } from '../services/abonnements.js';

const router = Router();
router.use(requireAuth);

router.get('/', (req, res) => res.json({ ...situation(req.cabinetId), places: places(req.cabinetId), formules: FORMULES }));

router.post('/', (req, res) => {
  if (req.user.role !== 'admin') throw new HttpError(403, 'Seul un administrateur du cabinet peut changer de formule');
  const formule = String(req.body?.formule || '');
  const p = places(req.cabinetId);
  const max = FORMULES[formule]?.places;
  if (max != null && p.membres > max) {
    throw new HttpError(409, `La formule ${FORMULES[formule].nom} est limitée à ${max} utilisateur(s) ; votre cabinet en compte ${p.membres}.`);
  }
  res.json({ ...changerFormule(req.cabinetId, formule), places: places(req.cabinetId), formules: FORMULES });
});

export default router;
