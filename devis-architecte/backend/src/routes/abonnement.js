import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { HttpError } from '../httpError.js';
import { changerFormule, FORMULES, situation } from '../services/abonnements.js';

const router = Router();
router.use(requireAuth);

router.get('/', (req, res) => res.json({ ...situation(req.cabinetId), formules: FORMULES }));

router.post('/', (req, res) => {
  if (req.user.role !== 'admin') throw new HttpError(403, 'Seul un administrateur du cabinet peut changer de formule');
  res.json({ ...changerFormule(req.cabinetId, String(req.body?.formule || '')), formules: FORMULES });
});

export default router;
