import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { demarrer, PDF, formFichier } from './helpers.js';
import { setClaudeClient } from '../src/services/analysePlan.js';
import { getDb } from '../src/db/index.js';
import { douzeMois } from '../src/routes/tableauDeBord.js';

const REP = { titre: 'R', echelle: '1/100', hauteur_sous_plafond_m: 3, pieces: [{ nom: 'Séjour', niveau: 'RDC', surface_m2: 40, longueur_m: 8, largeur_m: 5 }], murs: [{ designation: 'F', type: 'exterieur', longueur_m: 30, epaisseur_cm: 20 }], portes: 2, fenetres: 3, confiance: 'haute', remarques: [] };
let ctx;
before(async () => { ctx = await demarrer(); });
after(() => ctx.close());
afterEach(() => setClaudeClient(null));

test('douze mois glissants, le mois courant en dernier', () => {
  const m = douzeMois(new Date(Date.UTC(2026, 1, 15)));
  assert.equal(m.length, 12);
  assert.equal(m[0], '2025-03');
  assert.equal(m[11], '2026-02');
});

test('tableau de bord : vide puis alimenté, isolé par cabinet', async () => {
  const { api, inscrire } = ctx;
  setClaudeClient({ beta: { messages: { create: async () => ({ model: 'm', stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(REP) }] }) } } });
  const token = await inscrire();
  let t = (await api('GET', '/tableau-de-bord', { token })).data;
  assert.equal(t.par_mois.length, 12);
  assert.equal(t.a_encaisser, 0);
  assert.equal(t.devis.taux_acceptation, null);
  assert.equal(t.abonnement.nom, 'Essai gratuit');

  const c = (await api('POST', '/clients', { token, body: { nom: 'Karim', telephone: '0661000000' } })).data;
  const p = (await api('POST', '/projets', { token, body: { nom: 'Villa', ville: 'Rabat', type_construction: 'villa', client_id: c.id } })).data;
  const plan = (await api('POST', `/projets/${p.id}/plans`, { token, form: formFichier('plan', PDF, 'application/pdf', 'p.pdf') })).data;
  await api('POST', `/plans/${plan.id}/analyse`, { token });
  const d1 = (await api('POST', '/devis', { token, body: { plan_id: plan.id } })).data;
  const d2 = (await api('POST', '/devis', { token, body: { plan_id: plan.id } })).data;
  const d3 = (await api('POST', '/devis', { token, body: { plan_id: plan.id } })).data;
  await api('PUT', `/devis/${d1.id}`, { token, body: { statut: 'accepte' } });
  await api('PUT', `/devis/${d2.id}`, { token, body: { statut: 'refuse' } });
  await api('PUT', `/devis/${d3.id}`, { token, body: { statut: 'envoye' } });
  getDb().prepare("UPDATE devis SET date_envoi = datetime('now', '-9 days') WHERE id = ?").run(d3.id);

  const f = (await api('POST', `/devis/${d1.id}/factures`, { token, body: { type: 'acompte', pourcentage: 50 } })).data;
  const aujourdhui = new Date().toISOString().slice(0, 10);
  await api('POST', `/factures/${f.id}/paiements`, { token, body: { montant: 1000, mode: 'virement', date_paiement: aujourdhui } });
  getDb().prepare("UPDATE factures SET date_echeance = date('now', '-5 days') WHERE id = ?").run(f.id);

  t = (await api('GET', '/tableau-de-bord', { token })).data;
  assert.equal(t.mois.encaisse, 1000);
  assert.equal(t.mois.facture, f.total_ttc);
  assert.equal(t.par_mois.at(-1).encaisse, 1000);
  assert.equal(t.a_encaisser, Math.round((f.total_ttc - 1000) * 100) / 100);
  assert.equal(t.en_retard.nombre, 1);
  assert.equal(t.en_retard.factures[0].jours_retard, 5);
  assert.equal(t.devis.en_attente, 1);
  assert.equal(t.devis.montant_en_attente, d3.total_ttc);
  assert.equal(t.devis.taux_acceptation, 50);
  assert.equal(t.devis.a_relancer.length, 1);
  assert.equal(t.devis.a_relancer[0].numero, d3.numero);
  assert.equal(t.projets.en_cours, 1);
  assert.equal(t.projets.recents[0].nb_devis, 3);

  // Une facture annulée ne compte plus
  await api('DELETE', `/factures/${f.id}/paiements/${(await api('GET', `/factures/${f.id}`, { token })).data.paiements[0].id}`, { token });
  await api('POST', `/factures/${f.id}/annuler`, { token });
  t = (await api('GET', '/tableau-de-bord', { token })).data;
  assert.equal(t.mois.facture, 0);
  assert.equal(t.a_encaisser, 0);

  // Un autre cabinet ne voit rien
  const autre = await inscrire();
  const t2 = (await api('GET', '/tableau-de-bord', { token: autre })).data;
  assert.equal(t2.projets.en_cours, 0);
  assert.equal(t2.devis.en_attente, 0);
  assert.equal((await api('GET', '/tableau-de-bord')).status, 401);
});
