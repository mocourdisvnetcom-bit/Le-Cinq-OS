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
    `INSERT OR IGNORE INTO materiaux (cabinet_id, code, categorie, nom, unite, prix, ville)
     VALUES (NULL, @code, @categorie, @nom, @unite, @prix, @ville)`,
  );
  const tx = database.transaction((rows) => {
    let n = 0;
    for (const r of rows) n += insert.run(r).changes;
    return n;
  });
  return tx(materiauxParVille());
}

export function openDb(file = config.dbPath) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const database = new Database(file);
  database.pragma('journal_mode = WAL');
  database.pragma('foreign_keys = ON');
  database.exec(fs.readFileSync(path.join(here, 'schema.sql'), 'utf8'));
  seedMateriaux(database);
  return database;
}

export function getDb() {
  if (!db) db = openDb();
  return db;
}
