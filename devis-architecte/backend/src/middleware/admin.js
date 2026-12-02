import { HttpError } from '../httpError.js';

export function requireAdmin(req, _res, next) {
  if (req.user?.role !== 'admin') return next(new HttpError(403, 'Action réservée aux administrateurs du cabinet'));
  next();
}
