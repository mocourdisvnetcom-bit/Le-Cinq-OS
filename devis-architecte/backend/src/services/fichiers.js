import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { config } from '../config.js';
import { badRequest } from '../httpError.js';

// Types autorisés, vérifiés deux fois : type MIME déclaré, puis signature binaire du fichier.
export const TYPES = {
  'application/pdf': { ext: '.pdf', magic: (b) => b.subarray(0, 5).toString('latin1') === '%PDF-' },
  'image/png': { ext: '.png', magic: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  'image/jpeg': { ext: '.jpg', magic: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  'image/webp': { ext: '.webp', magic: (b) => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP' },
};

export function dossier(sousDossier) {
  const dir = path.join(config.uploadDir, sousDossier);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** Middleware multer : un seul fichier `champ`, nom aléatoire, types et taille limités. */
export function uploadUnique({ sousDossier, champ, types, maxBytes }) {
  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, dossier(sousDossier)),
    filename: (_req, file, cb) => cb(null, crypto.randomUUID() + TYPES[file.mimetype].ext),
  });
  const upload = multer({
    storage,
    limits: { fileSize: maxBytes, files: 1 },
    fileFilter: (_req, file, cb) =>
      types.includes(file.mimetype) ? cb(null, true) : cb(badRequest(`Format non accepté (${types.map((t) => TYPES[t].ext).join(', ')})`)),
  }).single(champ);

  return (req, res, next) =>
    upload(req, res, (err) => {
      if (err instanceof multer.MulterError) {
        return next(badRequest(err.code === 'LIMIT_FILE_SIZE' ? `Fichier trop volumineux (max ${Math.round(maxBytes / 1048576)} Mo)` : err.message));
      }
      if (err) return next(err);
      if (!req.file) return next(badRequest(`Aucun fichier reçu (champ « ${champ} »)`));
      // Contrôle du contenu réel : on refuse un fichier dont la signature ne correspond pas au type annoncé.
      const fd = fs.openSync(req.file.path, 'r');
      const head = Buffer.alloc(16);
      fs.readSync(fd, head, 0, 16, 0);
      fs.closeSync(fd);
      if (!TYPES[req.file.mimetype].magic(head)) {
        fs.rmSync(req.file.path, { force: true });
        return next(badRequest('Le contenu du fichier ne correspond pas à son type'));
      }
      next();
    });
}

export function sha256Fichier(p) {
  return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

/** Chemin absolu d'un fichier stocké, en refusant toute sortie du dossier. */
export function cheminStocke(sousDossier, nom) {
  const base = dossier(sousDossier);
  const p = path.resolve(base, nom);
  if (path.dirname(p) !== base) throw badRequest('Nom de fichier invalide');
  return p;
}

export function supprimerStocke(sousDossier, nom) {
  if (nom) fs.rmSync(cheminStocke(sousDossier, nom), { force: true });
}

export function envoyerStocke(res, sousDossier, nom, mime, nomTelechargement) {
  res.setHeader('Content-Type', mime);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, max-age=300');
  if (nomTelechargement) res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(nomTelechargement)}`);
  res.sendFile(cheminStocke(sousDossier, nom));
}
