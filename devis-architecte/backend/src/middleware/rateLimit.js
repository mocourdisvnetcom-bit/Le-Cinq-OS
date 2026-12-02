import { HttpError } from '../httpError.js';

// Limiteur simple en mémoire (suffisant pour une instance unique).
export function rateLimit({ windowMs, max }) {
  const hits = new Map();
  return (req, _res, next) => {
    const now = Date.now();
    const key = req.ip;
    const entry = hits.get(key);
    if (!entry || entry.reset < now) {
      hits.set(key, { count: 1, reset: now + windowMs });
      return next();
    }
    entry.count += 1;
    if (entry.count > max) return next(new HttpError(429, 'Trop de tentatives, réessayez dans quelques minutes'));
    next();
  };
}
