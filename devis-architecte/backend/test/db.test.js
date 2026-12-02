import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, seedMateriaux } from '../src/db/index.js';

test('le schéma crée toutes les tables', () => {
  const db = openDb(':memory:');
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map((r) => r.name);
  for (const t of ['users', 'cabinets', 'clients', 'projets', 'plans', 'materiaux', 'devis', 'lignes_devis', 'abonnements']) {
    assert.ok(tables.includes(t), `table ${t} manquante`);
  }
});

test('les matériaux par défaut sont en DH, par ville, et le seed est idempotent', () => {
  const db = openDb(':memory:');
  const { n } = db.prepare('SELECT COUNT(*) n FROM materiaux').get();
  assert.ok(n > 100);
  assert.equal(seedMateriaux(db), 0);
  const ciment = db.prepare("SELECT prix FROM materiaux WHERE code='GO-CIM' AND ville='Casablanca'").get();
  assert.ok(ciment.prix > 50 && ciment.prix < 150);
});

test('les contraintes sont appliquées (type de construction, clés étrangères)', () => {
  const db = openDb(':memory:');
  const cab = db.prepare("INSERT INTO cabinets (nom) VALUES ('C')").run().lastInsertRowid;
  const cli = db.prepare("INSERT INTO clients (cabinet_id, nom) VALUES (?, 'X')").run(cab).lastInsertRowid;
  assert.throws(() => db.prepare("INSERT INTO projets (cabinet_id, client_id, nom, ville, type_construction) VALUES (?,?,?,?,?)").run(cab, cli, 'P', 'Rabat', 'chateau'));
  assert.throws(() => db.prepare("INSERT INTO projets (cabinet_id, client_id, nom, ville, type_construction) VALUES (?,?,?,?,?)").run(cab, 999, 'P', 'Rabat', 'villa'));
});

test('le seed met à jour les libellés par défaut sans toucher aux prix des cabinets', () => {
  const db = openDb(':memory:');
  db.prepare("UPDATE materiaux SET nom = 'ancien nom' WHERE code = 'ME-FEN' AND cabinet_id IS NULL").run();
  const cab = db.prepare("INSERT INTO cabinets (nom) VALUES ('C')").run().lastInsertRowid;
  db.prepare("INSERT INTO materiaux (cabinet_id, code, categorie, nom, unite, prix, ville) VALUES (?, 'GO-CIM', 'x', 'perso', 'sac', 99, 'Rabat')").run(cab);
  seedMateriaux(db);
  assert.match(db.prepare("SELECT nom FROM materiaux WHERE code='ME-FEN' AND ville='Rabat' AND cabinet_id IS NULL").get().nom, /environ/);
  assert.equal(db.prepare('SELECT prix FROM materiaux WHERE cabinet_id = ?').get(cab).prix, 99);
});
