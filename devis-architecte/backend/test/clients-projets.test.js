import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { demarrer } from './helpers.js';

let ctx;
before(async () => { ctx = await demarrer(); });
after(() => ctx.close());

test('CRUD et recherche des clients', async () => {
  const { api, inscrire } = ctx;
  const token = await inscrire();
  assert.equal((await api('POST', '/clients', { token, body: { nom: '' } })).status, 400);
  const a = await api('POST', '/clients', { token, body: { nom: 'Youssef Benali', telephone: '0661000000', ville: 'Rabat' } });
  assert.equal(a.status, 201);
  await api('POST', '/clients', { token, body: { nom: 'Société Atlas Immo', email: 'contact@atlas.ma', ville: 'Casablanca' } });
  await api('POST', '/clients', { token, body: { nom: '100%_réel', ville: 'Fès' } });

  assert.equal((await api('GET', '/clients?q=atlas', { token })).data.length, 1);
  assert.equal((await api('GET', '/clients?q=Rabat', { token })).data.length, 1);
  assert.equal((await api('GET', '/clients?q=%25', { token })).data.length, 1, '% est cherché littéralement');
  assert.equal((await api('GET', '/clients', { token })).data.length, 3);

  const maj = await api('PUT', `/clients/${a.data.id}`, { token, body: { email: 'y.benali@gmail.com' } });
  assert.equal(maj.data.email, 'y.benali@gmail.com');
  assert.equal(maj.data.nom, 'Youssef Benali');

  // isolation entre cabinets
  const autre = await inscrire();
  assert.equal((await api('GET', `/clients/${a.data.id}`, { token: autre })).status, 404);
  assert.equal((await api('GET', '/clients', { token: autre })).data.length, 0);

  assert.equal((await api('DELETE', `/clients/${a.data.id}`, { token })).status, 204);
  assert.equal((await api('GET', `/clients/${a.data.id}`, { token })).status, 404);
});

test('CRUD, filtres et recherche des projets', async () => {
  const { api, inscrire } = ctx;
  const token = await inscrire();
  const cli = (await api('POST', '/clients', { token, body: { nom: 'Karim Tazi' } })).data;

  assert.equal((await api('POST', '/projets', { token, body: { nom: 'X', ville: 'Rabat', type_construction: 'chateau', client_id: cli.id } })).status, 400);
  assert.equal((await api('POST', '/projets', { token, body: { nom: 'X', ville: 'Rabat', type_construction: 'villa' } })).status, 400);

  const v = await api('POST', '/projets', { token, body: { nom: 'Villa Palmeraie', ville: 'Marrakech', type_construction: 'villa', client_id: cli.id, surface_terrain: 600 } });
  assert.equal(v.status, 201);
  assert.equal(v.data.client_nom, 'Karim Tazi');
  await api('POST', '/projets', { token, body: { nom: 'Résidence Hay Riad', ville: 'Rabat', type_construction: 'immeuble', client_id: cli.id } });
  await api('POST', '/projets', { token, body: { nom: 'Boutique Maârif', ville: 'Casablanca', type_construction: 'local_commercial', client_id: cli.id } });

  assert.equal((await api('GET', '/projets', { token })).data.length, 3);
  assert.equal((await api('GET', '/projets?type=immeuble', { token })).data.length, 1);
  assert.equal((await api('GET', '/projets?ville=Marrakech', { token })).data.length, 1);
  assert.equal((await api('GET', '/projets?q=tazi', { token })).data.length, 3, 'recherche par nom du client');
  assert.equal((await api('GET', '/projets?q=boutique', { token })).data.length, 1);

  const maj = await api('PUT', `/projets/${v.data.id}`, { token, body: { type_construction: 'immeuble', statut: 'termine' } });
  assert.equal(maj.data.type_construction, 'immeuble');

  // un client avec des projets ne peut pas être supprimé
  assert.equal((await api('DELETE', `/clients/${cli.id}`, { token })).status, 409);
  // un autre cabinet ne peut pas rattacher un projet à ce client
  const autre = await inscrire();
  assert.equal((await api('POST', '/projets', { token: autre, body: { nom: 'P', ville: 'Rabat', type_construction: 'villa', client_id: cli.id } })).status, 400);
  assert.equal((await api('DELETE', `/projets/${v.data.id}`, { token: autre })).status, 404);

  assert.equal((await api('DELETE', `/projets/${v.data.id}`, { token })).status, 204);
  assert.equal((await api('GET', '/projets', { token })).data.length, 2);
});
