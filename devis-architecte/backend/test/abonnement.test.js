import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { demarrer, PDF, formFichier } from './helpers.js';
import { setClaudeClient } from '../src/services/analysePlan.js';
import { getDb } from '../src/db/index.js';

const REP = { titre: 'R', echelle: '1/100', hauteur_sous_plafond_m: 3, pieces: [{ nom: 'Séjour', niveau: 'RDC', surface_m2: 30, longueur_m: 6, largeur_m: 5 }], murs: [{ designation: 'F', type: 'exterieur', longueur_m: 22, epaisseur_cm: 20 }], portes: 2, fenetres: 2, confiance: 'haute', remarques: [] };
let ctx;
before(async () => { ctx = await demarrer(); });
after(() => ctx.close());
afterEach(() => setClaudeClient(null));

async function prepa() {
  setClaudeClient({ beta: { messages: { create: async () => ({ model: 'm', stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(REP) }] }) } } });
  const { api, inscrire } = ctx;
  const token = await inscrire();
  const c = (await api('POST', '/clients', { token, body: { nom: 'C' } })).data;
  const p = (await api('POST', '/projets', { token, body: { nom: 'P', ville: 'Rabat', type_construction: 'villa', client_id: c.id } })).data;
  const plan = (await api('POST', `/projets/${p.id}/plans`, { token, form: formFichier('plan', PDF, 'application/pdf', 'p.pdf') })).data;
  const me = (await api('GET', '/auth/me', { token })).data.user;
  return { token, plan, cab: me.cabinet_id };
}

test('essai : quota de 10 analyses puis blocage, changement de formule', async () => {
  const { api } = ctx;
  const { token, plan, cab } = await prepa();
  let s = (await api('GET', '/abonnement', { token })).data;
  assert.equal(s.abonnement.formule, 'essai');
  assert.equal(s.restantes, 10);
  assert.ok(s.formules.cabinet.prix_mensuel > 0);

  assert.equal((await api('POST', `/plans/${plan.id}/analyse`, { token })).status, 200);
  assert.equal((await api('GET', '/abonnement', { token })).data.analyses_utilisees, 1);

  // une analyse en échec n'est pas décomptée
  setClaudeClient({ beta: { messages: { create: async () => ({ model: 'm', stop_reason: 'refusal', content: [] }) } } });
  await api('POST', `/plans/${plan.id}/analyse`, { token });
  assert.equal((await api('GET', '/abonnement', { token })).data.analyses_utilisees, 1);

  const ins = getDb().prepare('INSERT INTO analyses_log (cabinet_id) VALUES (?)');
  for (let i = 0; i < 9; i++) ins.run(cab);
  const bloque = await api('POST', `/plans/${plan.id}/analyse`, { token });
  assert.equal(bloque.status, 402);
  assert.match(bloque.data.error, /Quota atteint/);

  assert.equal((await api('POST', '/abonnement', { token, body: { formule: 'essai' } })).status, 400);
  s = (await api('POST', '/abonnement', { token, body: { formule: 'solo' } })).data;
  assert.equal(s.abonnement.formule, 'solo');
  assert.equal(s.analyses_max, 30);
  assert.equal(s.expire, false);
  assert.equal(getDb().prepare("SELECT COUNT(*) n FROM abonnements WHERE cabinet_id = ? AND statut = 'actif'").get(cab).n, 1);

  s = (await api('POST', '/abonnement', { token, body: { formule: 'entreprise' } })).data;
  assert.equal(s.restantes, null, 'illimité');
});

test('abonnement expiré : analyse et création de devis bloquées, lecture possible', async () => {
  const { api } = ctx;
  const { token, plan, cab } = await prepa();
  assert.equal((await api('POST', `/plans/${plan.id}/analyse`, { token })).status, 200);
  getDb().prepare("UPDATE abonnements SET date_fin = date('now', '-1 day') WHERE cabinet_id = ?").run(cab);
  assert.equal((await api('GET', '/cabinet', { token })).data.abonnement.expire, true);
  assert.equal((await api('POST', `/plans/${plan.id}/analyse`, { token })).status, 402);
  const d = await api('POST', '/devis', { token, body: { plan_id: plan.id } });
  assert.equal(d.status, 402);
  assert.match(d.data.error, /expiré/);
  assert.equal((await api('GET', `/plans/${plan.id}/quantites`, { token })).status, 200);
  assert.equal((await api('GET', '/projets', { token })).status, 200);
});
