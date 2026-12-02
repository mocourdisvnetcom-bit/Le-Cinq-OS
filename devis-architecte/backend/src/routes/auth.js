import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { getDb } from '../db/index.js';
import { requireAuth, signToken } from '../middleware/auth.js';
import { rateLimit } from '../middleware/rateLimit.js';
import { badRequest, HttpError } from '../httpError.js';

const router = Router();
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 30 });
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const profil = (db, userId) =>
  db.prepare(
    `SELECT u.id, u.email, u.nom, u.role, u.cabinet_id, c.nom AS cabinet_nom
       FROM users u JOIN cabinets c ON c.id = u.cabinet_id WHERE u.id = ?`,
  ).get(userId);

router.post('/register', limiter, (req, res) => {
  const { email, password, nom, cabinet_nom } = req.body || {};
  if (!email || !EMAIL_RE.test(email)) throw badRequest('Email invalide');
  if (!password || String(password).length < 8) throw badRequest('Le mot de passe doit contenir au moins 8 caractères');
  if (!cabinet_nom || !String(cabinet_nom).trim()) throw badRequest('Le nom du cabinet est obligatoire');

  const db = getDb();
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) throw new HttpError(409, 'Un compte existe déjà avec cet email');

  const hash = bcrypt.hashSync(String(password), 10);
  const userId = db.transaction(() => {
    const cab = db.prepare('INSERT INTO cabinets (nom, email) VALUES (?, ?)').run(String(cabinet_nom).trim(), email).lastInsertRowid;
    db.prepare(
      "INSERT INTO abonnements (cabinet_id, formule, statut, prix_mensuel, analyses_max, date_fin) VALUES (?, 'essai', 'actif', 0, 10, date('now', '+14 days'))",
    ).run(cab);
    return db.prepare("INSERT INTO users (cabinet_id, email, password_hash, nom, role) VALUES (?, ?, ?, ?, 'admin')")
      .run(cab, email.trim(), hash, nom ? String(nom).trim() : null).lastInsertRowid;
  })();

  const user = profil(db, userId);
  res.status(201).json({ token: signToken(user), user });
});

router.post('/login', limiter, (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) throw badRequest('Email et mot de passe requis');
  const db = getDb();
  const row = db.prepare('SELECT id, password_hash FROM users WHERE email = ?').get(String(email).trim());
  if (!row || !bcrypt.compareSync(String(password), row.password_hash)) throw new HttpError(401, 'Email ou mot de passe incorrect');
  const user = profil(db, row.id);
  res.json({ token: signToken(user), user });
});

router.put('/mot-de-passe', requireAuth, limiter, (req, res) => {
  const { actuel, nouveau } = req.body || {};
  const db = getDb();
  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user.id);
  if (!actuel || !bcrypt.compareSync(String(actuel), row.password_hash)) throw new HttpError(400, 'Mot de passe actuel incorrect');
  if (!nouveau || String(nouveau).length < 8) throw badRequest('Le nouveau mot de passe doit contenir au moins 8 caractères');
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(bcrypt.hashSync(String(nouveau), 10), req.user.id);
  res.json({ ok: true });
});

router.get('/me', requireAuth, (req, res) => res.json({ user: profil(getDb(), req.user.id) }));

export default router;
