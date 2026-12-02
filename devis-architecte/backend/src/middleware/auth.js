import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { getDb } from '../db/index.js';
import { HttpError } from '../httpError.js';

export function signToken(user) {
  return jwt.sign({ sub: user.id, cab: user.cabinet_id }, config.jwtSecret, { expiresIn: config.jwtExpiresIn });
}

export function requireAuth(req, _res, next) {
  const header = req.get('authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return next(new HttpError(401, 'Authentification requise'));
  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret);
  } catch {
    return next(new HttpError(401, 'Session expirée ou invalide'));
  }
  const user = getDb().prepare('SELECT id, cabinet_id, email, nom, role FROM users WHERE id = ?').get(payload.sub);
  if (!user) return next(new HttpError(401, 'Utilisateur introuvable'));
  req.user = user;
  req.cabinetId = user.cabinet_id;
  next();
}
