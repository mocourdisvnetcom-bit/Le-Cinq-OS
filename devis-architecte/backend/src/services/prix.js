import { getDb } from '../db/index.js';
import { VILLES } from '../db/materiauxDefaut.js';

export const VILLE_PAR_DEFAUT = 'Marrakech';
export const villeTarif = (ville) => (VILLES[ville] ? ville : VILLE_PAR_DEFAUT);

/** Bibliothèque de prix pour une ville : prix du cabinet s'il existe, sinon prix par défaut. */
export function materiauxPourVille(cabinetId, ville) {
  const v = villeTarif(ville);
  return getDb().prepare(
    `SELECT d.code, d.categorie, d.nom, d.unite, d.ville, d.prix AS prix_defaut,
            COALESCE(c.prix, d.prix) AS prix, COALESCE(c.id, d.id) AS id, c.id IS NOT NULL AS personnalise
       FROM materiaux d
       LEFT JOIN materiaux c ON c.cabinet_id = @cab AND c.code = d.code AND c.ville = d.ville
      WHERE d.cabinet_id IS NULL AND d.ville = @v
      ORDER BY d.code`,
  ).all({ cab: cabinetId, v }).map((m) => ({ ...m, personnalise: Boolean(m.personnalise) }));
}
