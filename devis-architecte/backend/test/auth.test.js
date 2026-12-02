import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { demarrer, PNG, formFichier } from './helpers.js';

let ctx;
before(async () => { ctx = await demarrer(); });
after(() => ctx.close());

test('inscription, connexion et /me', async () => {
  const { api } = ctx;
  const reg = await api('POST', '/auth/register', { body: { email: 'a@cabinet.ma', password: 'secret123', nom: 'Amine', cabinet_nom: 'Atelier A' } });
  assert.equal(reg.status, 201);
  assert.ok(reg.data.token);
  assert.equal(reg.data.user.cabinet_nom, 'Atelier A');

  assert.equal((await api('POST', '/auth/register', { body: { email: 'A@cabinet.ma', password: 'secret123', cabinet_nom: 'X' } })).status, 409);
  assert.equal((await api('POST', '/auth/register', { body: { email: 'b@cabinet.ma', password: 'court', cabinet_nom: 'X' } })).status, 400);

  assert.equal((await api('POST', '/auth/login', { body: { email: 'a@cabinet.ma', password: 'mauvais' } })).status, 401);
  const login = await api('POST', '/auth/login', { body: { email: 'a@cabinet.ma', password: 'secret123' } });
  assert.equal(login.status, 200);

  const me = await api('GET', '/auth/me', { token: login.data.token });
  assert.equal(me.data.user.email, 'a@cabinet.ma');
  assert.equal((await api('GET', '/auth/me')).status, 401);
  assert.equal((await api('GET', '/auth/me', { token: 'faux' })).status, 401);
});

test('profil du cabinet et logo', async () => {
  const { api, inscrire } = ctx;
  const token = await inscrire();
  const cab = await api('GET', '/cabinet', { token });
  assert.equal(cab.data.abonnement.formule, 'essai');

  const maj = await api('PUT', '/cabinet', { token, body: { adresse: '12 Bd Zerktouni', telephone: '+212 5 22 00 00 00', ville: 'Casablanca' } });
  assert.equal(maj.data.adresse, '12 Bd Zerktouni');
  assert.equal((await api('PUT', '/cabinet', { token, body: { nom: '' } })).status, 400);

  const up = await api('POST', '/cabinet/logo', { token, form: formFichier('logo', PNG, 'image/png', 'logo.png') });
  assert.equal(up.status, 200);
  assert.equal(up.data.has_logo, true);
  const logo = await api('GET', '/cabinet/logo', { token });
  assert.equal(logo.headers.get('content-type'), 'image/png');
  assert.ok(logo.data.equals(PNG));

  // faux PNG (contenu texte) refusé
  const faux = await api('POST', '/cabinet/logo', { token, form: formFichier('logo', Buffer.from('pas une image'), 'image/png', 'x.png') });
  assert.equal(faux.status, 400);
  // un autre cabinet ne voit pas ce logo
  const autre = await inscrire();
  assert.equal((await api('GET', '/cabinet/logo', { token: autre })).status, 404);
});
