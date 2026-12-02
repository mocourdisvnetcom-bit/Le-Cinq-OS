import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { config } from '../config.js';
import { materiauxParVille } from './materiauxDefaut.js';

const here = path.dirname(fileURLToPath(import.meta.url));
let db;

export function seedMateriaux(database) {
  const insert = database.prepare(
    `INSERT INTO materiaux (cabinet_id, code, categorie, nom, unite, prix, ville)
     VALUES (NULL, @code, @categorie, @nom, @unite, @prix, @ville)
     ON CONFLICT (IFNULL(cabinet_id, 0), code, ville) DO UPDATE SET
       categorie = excluded.categorie, nom = excluded.nom, unite = excluded.unite, prix = excluded.prix, updated_at = datetime('now')
     WHERE materiaux.nom IS NOT excluded.nom OR materiaux.prix IS NOT excluded.prix
        OR materiaux.unite IS NOT excluded.unite OR materiaux.categorie IS NOT excluded.categorie`,
  );
  const tx = database.transaction((rows) => {
    let n = 0;
    for (const r of rows) n += insert.run(r).changes;
    return n;
  });
  return tx(materiauxParVille());
}

// Colonnes ajoutées après la création initiale des tables (les bases existantes sont mises à jour).
const COLONNES_AJOUTEES = {
  cabinets: { identifiant_fiscal: 'TEXT', rc: 'TEXT', patente: 'TEXT', rib: 'TEXT' },
  devis: { date_envoi: 'TEXT', derniere_relance: 'TEXT', nb_relances: 'INTEGER NOT NULL DEFAULT 0' },
};

function migrer(database) {
  for (const [table, cols] of Object.entries(COLONNES_AJOUTEES)) {
    const existantes = new Set(database.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name));
    for (const [col, type] of Object.entries(cols)) {
      if (!existantes.has(col)) database.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${type}`);
    }
  }
}

export function openDb(file = config.dbPath) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const database = new Database(file);
  database.pragma('journal_mode = WAL');
  database.pragma('foreign_keys = ON');
  database.exec(fs.readFileSync(path.join(here, 'schema.sql'), 'utf8'));
  migrer(database);
  seedMateriaux(database);
  return database;
}

export function getDb() {
  if (!db) db = openDb();
  return db;
}
