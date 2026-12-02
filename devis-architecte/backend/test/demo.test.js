import { test } from 'node:test';
import assert from 'node:assert/strict';
import { creerDemo, DEMO } from '../src/db/demo.js';
import { getDb } from '../src/db/index.js';

test('compte de démonstration : créé, idempotent, réinitialisable', async () => {
  assert.equal((await creerDemo()).cree, true);
  assert.equal((await creerDemo()).cree, false);
  const db = getDb();
  const { cabinet_id: cab } = db.prepare('SELECT cabinet_id FROM users WHERE email = ?').get(DEMO.email);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM devis WHERE cabinet_id = ?').get(cab).n, 3);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM factures WHERE cabinet_id = ?').get(cab).n, 2);
  assert.equal((await creerDemo({ reset: true })).cree, true);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM users WHERE email = ?').get(DEMO.email).n, 1);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM devis WHERE cabinet_id = ?').get(cab).n, 0, 'ancien cabinet supprimé');
});
