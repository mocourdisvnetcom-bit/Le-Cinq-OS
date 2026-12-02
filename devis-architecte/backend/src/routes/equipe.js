import crypto from 'node:crypto';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { getDb } from '../db/index.js';
import { requireAuth, signToken } from '../middleware/auth.js';
import { requireAdmin } from '../middleware/admin.js';
import { rateLimit } from '../middleware/rateLimit.js';
import { badRequest, HttpError, notFound } from '../httpError.js';
import { idParam } from '../validation.js';
import { places } from '../services/abonnements.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ROLES = ['admin', 'membre'];
const hash = (t) => crypto.createHash('sha256').update(t).digest('hex');

// --- Gestion de l'équipe : /api/equipe ------------------------------------
export const equipe = Router();
equipe.use(requireAuth);

equipe.get('/', (req, res) => {
  const db = getDb();
  const membres = db.prepare('SELECT id, email, nom, role, created_at FROM users WHERE cabinet_id = ? ORDER BY created_at, id').all(req.cabinetId);
  const invitations = req.user.role === 'admin'
    ? db.prepare(
      `SELECT id, email, nom, role, expires_at, created_at FROM invitations
        WHERE cabinet_id = ? AND accepted_at IS NULL AND expires_at > datetime('now') ORDER BY id DESC`,
    ).all(req.cabinetId)
    : [];
  res.json({ membres, invitations, places: places(req.cabinetId), moi: req.user.id });
});

equipe.post('/invitations', requireAdmin, (req, res) => {
  const email = String(req.body?.email || '').trim();
  const role = req.body?.role || 'membre';
  if (!EMAIL_RE.test(email)) throw badRequest('Email invalide');
  if (!ROLES.includes(role)) throw badRequest('Rôle invalide');
  const db = getDb();
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) throw new HttpError(409, 'Cet email a déjà un compte');
  const p = places(req.cabinetId);
  // réinviter le même email remplace l'invitation existante : elle ne prend pas de place en plus
  const dejaInvite = db.prepare(
    "SELECT 1 FROM invitations WHERE cabinet_id = ? AND email = ? AND accepted_at IS NULL AND expires_at > datetime('now')",
  ).get(req.cabinetId, email);
  if (p.max != null && p.utilisees - (dejaInvite ? 1 : 0) >= p.max) {
    throw new HttpError(402, `Votre formule permet ${p.max} utilisateur(s). Passez à une formule supérieure pour inviter d’autres collaborateurs.`);
  }
  // une seule invitation valide par email : la précédente est remplacée
  db.prepare("DELETE FROM invitations WHERE cabinet_id = ? AND email = ? AND accepted_at IS NULL").run(req.cabinetId, email);
  const token = crypto.randomBytes(32).toString('base64url');
  const id = db.prepare(
    `INSERT INTO invitations (cabinet_id, email, nom, role, token_hash, expires_at, created_by)
     VALUES (?, ?, ?, ?, ?, datetime('now', '+7 days'), ?)`,
  ).run(req.cabinetId, email, req.body?.nom ? String(req.body.nom).trim().slice(0, 100) : null, role, hash(token), req.user.id).lastInsertRowid;
  // Le lien n'est renvoyé qu'une fois (seule son empreinte est stockée) : l'admin le transmet au collaborateur.
  res.status(201).json({ id, email, role, token, lien: `/invitation/${token}` });
});

equipe.delete('/invitations/:id', requireAdmin, (req, res) => {
  const r = getDb().prepare('DELETE FROM invitations WHERE id = ? AND cabinet_id = ? AND accepted_at IS NULL').run(idParam(req.params.id), req.cabinetId);
  if (!r.changes) throw notFound('Invitation introuvable');
  res.status(204).end();
});

function membre(id, cabinetId) {
  const u = getDb().prepare('SELECT id, role FROM users WHERE id = ? AND cabinet_id = ?').get(id, cabinetId);
  if (!u) throw notFound('Membre introuvable');
  return u;
}
const nbAdmins = (cabinetId) => getDb().prepare("SELECT COUNT(*) AS n FROM users WHERE cabinet_id = ? AND role = 'admin'").get(cabinetId).n;

equipe.put('/:id', requireAdmin, (req, res) => {
  const u = membre(idParam(req.params.id), req.cabinetId);
  const role = req.body?.role;
  if (!ROLES.includes(role)) throw badRequest('Rôle invalide');
  if (u.role === 'admin' && role !== 'admin' && nbAdmins(req.cabinetId) <= 1) throw new HttpError(409, 'Le cabinet doit garder au moins un administrateur');
  getDb().prepare('UPDATE users SET role = ? WHERE id = ?').run(role, u.id);
  res.json({ id: u.id, role });
});

equipe.delete('/:id', requireAdmin, (req, res) => {
  const u = membre(idParam(req.params.id), req.cabinetId);
  if (u.id === req.user.id) throw new HttpError(409, 'Vous ne pouvez pas vous retirer vous-même');
  if (u.role === 'admin' && nbAdmins(req.cabinetId) <= 1) throw new HttpError(409, 'Le cabinet doit garder au moins un administrateur');
  getDb().prepare('DELETE FROM users WHERE id = ?').run(u.id); // son jeton devient invalide immédiatement
  res.status(204).end();
});

// --- Acceptation d'une invitation (public) : /api/invitations -------------
export const invitations = Router();
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 30 });

function invitationValide(token) {
  const inv = getDb().prepare(
    `SELECT i.*, c.nom AS cabinet_nom FROM invitations i JOIN cabinets c ON c.id = i.cabinet_id
      WHERE i.token_hash = ? AND i.accepted_at IS NULL AND i.expires_at > datetime('now')`,
  ).get(hash(String(token)));
  if (!inv) throw notFound('Invitation invalide, déjà utilisée ou expirée');
  return inv;
}

invitations.get('/:token', limiter, (req, res) => {
  const inv = invitationValide(req.params.token);
  res.json({ email: inv.email, nom: inv.nom, role: inv.role, cabinet_nom: inv.cabinet_nom });
});

invitations.post('/:token/accepter', limiter, (req, res) => {
  const inv = invitationValide(req.params.token);
  const password = String(req.body?.password || '');
  if (password.length < 8) throw badRequest('Le mot de passe doit contenir au moins 8 caractères');
  const db = getDb();
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(inv.email)) throw new HttpError(409, 'Cet email a déjà un compte');
  const nom = String(req.body?.nom || inv.nom || '').trim() || null;
  const userId = db.transaction(() => {
    db.prepare("UPDATE invitations SET accepted_at = datetime('now') WHERE id = ?").run(inv.id);
    return db.prepare('INSERT INTO users (cabinet_id, email, password_hash, nom, role) VALUES (?, ?, ?, ?, ?)')
      .run(inv.cabinet_id, inv.email, bcrypt.hashSync(password, 10), nom, inv.role).lastInsertRowid;
  })();
  const user = db.prepare(
    'SELECT u.id, u.email, u.nom, u.role, u.cabinet_id, c.nom AS cabinet_nom FROM users u JOIN cabinets c ON c.id = u.cabinet_id WHERE u.id = ?',
  ).get(userId);
  res.status(201).json({ token: signToken(user), user });
});
