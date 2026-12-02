import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { demarrer } from './helpers.js';

let ctx;
before(async () => { ctx = await demarrer(); });
after(() => ctx.close());

test('invitation, acceptation, rôles et retrait', async () => {
  const { api, inscrire } = ctx;
  const admin = await inscrire();

  const inv = await api('POST', '/equipe/invitations', { token: admin, body: { email: 'salma@cabinet.ma', nom: 'Salma', role: 'membre' } });
  assert.equal(inv.status, 201);
  assert.ok(inv.data.token.length > 30);
  let eq = (await api('GET', '/equipe', { token: admin })).data;
  assert.equal(eq.invitations.length, 1);
  assert.equal(eq.places.utilisees, 2);

  // page publique d'invitation
  const info = await api('GET', `/invitations/${inv.data.token}`);
  assert.equal(info.data.email, 'salma@cabinet.ma');
  assert.equal((await api('GET', '/invitations/faux-jeton')).status, 404);
  assert.equal((await api('POST', `/invitations/${inv.data.token}/accepter`, { body: { password: 'court' } })).status, 400);
  const acc = await api('POST', `/invitations/${inv.data.token}/accepter`, { body: { password: 'motdepasse' } });
  assert.equal(acc.status, 201);
  assert.equal(acc.data.user.role, 'membre');
  assert.equal((await api('POST', `/invitations/${inv.data.token}/accepter`, { body: { password: 'motdepasse' } })).status, 404, 'usage unique');
  const membre = acc.data.token;

  // le membre partage les données du cabinet…
  const c = await api('POST', '/clients', { token: admin, body: { nom: 'Client commun' } });
  assert.equal((await api('GET', `/clients/${c.data.id}`, { token: membre })).status, 200);
  assert.equal((await api('POST', '/clients', { token: membre, body: { nom: 'Ajouté par le membre' } })).status, 201);
  // …mais pas les actions d'administration
  assert.equal((await api('PUT', '/cabinet', { token: membre, body: { nom: 'X' } })).status, 403);
  assert.equal((await api('PUT', '/materiaux/GO-CIM', { token: membre, body: { ville: 'Rabat', prix: 1 } })).status, 403);
  assert.equal((await api('POST', '/abonnement', { token: membre, body: { formule: 'solo' } })).status, 403);
  assert.equal((await api('POST', '/equipe/invitations', { token: membre, body: { email: 'x@y.ma' } })).status, 403);
  assert.equal((await api('GET', '/equipe', { token: membre })).data.invitations.length, 0);

  // rôles : au moins un administrateur
  eq = (await api('GET', '/equipe', { token: admin })).data;
  const moi = eq.moi; const salma = eq.membres.find((m) => m.email === 'salma@cabinet.ma').id;
  assert.equal((await api('PUT', `/equipe/${moi}`, { token: admin, body: { role: 'membre' } })).status, 409);
  assert.equal((await api('PUT', `/equipe/${salma}`, { token: admin, body: { role: 'admin' } })).status, 200);
  assert.equal((await api('PUT', '/cabinet', { token: membre, body: { ville: 'Rabat' } })).status, 200, 'le nouveau rôle s’applique immédiatement');
  await api('PUT', `/equipe/${salma}`, { token: admin, body: { role: 'membre' } });

  // isolation : un autre cabinet ne peut pas agir sur ce membre
  const autre = await inscrire();
  assert.equal((await api('DELETE', `/equipe/${salma}`, { token: autre })).status, 404);

  assert.equal((await api('DELETE', `/equipe/${moi}`, { token: admin })).status, 409);
  assert.equal((await api('DELETE', `/equipe/${salma}`, { token: admin })).status, 204);
  assert.equal((await api('GET', '/clients', { token: membre })).status, 401, 'compte retiré : jeton refusé');
});

test('places limitées par la formule', async () => {
  const { api, inscrire } = ctx;
  const admin = await inscrire();
  // essai : 3 places (l'admin + 2)
  assert.equal((await api('POST', '/equipe/invitations', { token: admin, body: { email: 'a1@x.ma' } })).status, 201);
  const i2 = await api('POST', '/equipe/invitations', { token: admin, body: { email: 'a2@x.ma' } });
  assert.equal(i2.status, 201);
  const plein = await api('POST', '/equipe/invitations', { token: admin, body: { email: 'a3@x.ma' } });
  assert.equal(plein.status, 402);
  // réinviter le même email remplace l'invitation (pas de place en plus)
  assert.equal((await api('POST', '/equipe/invitations', { token: admin, body: { email: 'a2@x.ma' } })).status, 201);
  // annuler une invitation libère une place
  const eq = (await api('GET', '/equipe', { token: admin })).data;
  assert.equal((await api('DELETE', `/equipe/invitations/${eq.invitations[0].id}`, { token: admin })).status, 204);
  assert.equal((await api('POST', '/equipe/invitations', { token: admin, body: { email: 'a3@x.ma' } })).status, 201);
  // descendre en Solo (1 place) est refusé tant qu'il y a plusieurs membres
  const tok = (await api('POST', '/equipe/invitations', { token: admin, body: { email: 'a3@x.ma' } })).data.token;
  await api('POST', `/invitations/${tok}/accepter`, { body: { password: 'motdepasse' } });
  assert.equal((await api('POST', '/abonnement', { token: admin, body: { formule: 'solo' } })).status, 409);
  assert.equal((await api('POST', '/abonnement', { token: admin, body: { formule: 'cabinet' } })).status, 200);
});

test('changement de mot de passe', async () => {
  const { api } = ctx;
  const reg = await api('POST', '/auth/register', { body: { email: 'mdp@x.ma', password: 'ancienmdp1', cabinet_nom: 'C' } });
  const token = reg.data.token;
  assert.equal((await api('PUT', '/auth/mot-de-passe', { token, body: { actuel: 'faux', nouveau: 'nouveaumdp' } })).status, 400);
  assert.equal((await api('PUT', '/auth/mot-de-passe', { token, body: { actuel: 'ancienmdp1', nouveau: 'nouveaumdp' } })).status, 200);
  assert.equal((await api('POST', '/auth/login', { body: { email: 'mdp@x.ma', password: 'ancienmdp1' } })).status, 401);
  assert.equal((await api('POST', '/auth/login', { body: { email: 'mdp@x.ma', password: 'nouveaumdp' } })).status, 200);
});
