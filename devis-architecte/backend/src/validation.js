import { badRequest } from './httpError.js';

/** Nettoie un sous-ensemble de champs texte (trim, '' → null). */
export function champsTexte(body, champs) {
  const out = {};
  for (const c of champs) {
    if (body?.[c] === undefined) continue;
    const v = body[c] === null ? '' : String(body[c]).trim();
    out[c] = v === '' ? null : v;
  }
  return out;
}

export function idParam(v) {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) throw badRequest('Identifiant invalide');
  return n;
}

export function motifRecherche(q) {
  const s = String(q || '').trim();
  return s ? `%${s.replace(/[\\%_]/g, (m) => `\\${m}`)}%` : null;
}

export function update(db, table, id, cabinetId, data) {
  const cols = Object.keys(data);
  if (!cols.length) return;
  db.prepare(
    `UPDATE ${table} SET ${cols.map((c) => `${c} = @${c}`).join(', ')}, updated_at = datetime('now') WHERE id = @id AND cabinet_id = @cabinetId`,
  ).run({ ...data, id, cabinetId });
}
