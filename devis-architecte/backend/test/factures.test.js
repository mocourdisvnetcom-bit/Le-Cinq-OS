import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { demarrer, PDF, formFichier } from './helpers.js';
import { setClaudeClient } from '../src/services/analysePlan.js';
import { getDb, openDb } from '../src/db/index.js';
import { montantEnLettres } from '../src/services/lettres.js';

const REP = { titre: 'R', echelle: '1/100', hauteur_sous_plafond_m: 3, pieces: [{ nom: 'Séjour', niveau: 'RDC', surface_m2: 40, longueur_m: 8, largeur_m: 5 }, { nom: 'SDB', niveau: 'RDC', surface_m2: 6, longueur_m: 3, largeur_m: 2 }], murs: [{ designation: 'F', type: 'exterieur', longueur_m: 30, epaisseur_cm: 20 }, { designation: 'C', type: 'interieur', longueur_m: 10, epaisseur_cm: 10 }], portes: 3, fenetres: 4, confiance: 'haute', remarques: [] };
let ctx;
before(async () => { ctx = await demarrer(); });
after(() => ctx.close());
afterEach(() => setClaudeClient(null));

async function devisAccepte() {
  setClaudeClient({ beta: { messages: { create: async () => ({ model: 'm', stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(REP) }] }) } } });
  const { api, inscrire } = ctx;
  const token = await inscrire();
  await api('PUT', '/cabinet', { token, body: { ice: '001234567000089', identifiant_fiscal: '12345678', rc: '98765 Casablanca', patente: '35123456', rib: '011 780 0000123456789012 34' } });
  const c = (await api('POST', '/clients', { token, body: { nom: 'Karim Tazi', adresse: '12 rue X', ville: 'Rabat', telephone: '0661000000', cin_ice: 'AB123456' } })).data;
  const p = (await api('POST', '/projets', { token, body: { nom: 'Villa', ville: 'Rabat', type_construction: 'villa', client_id: c.id } })).data;
  const plan = (await api('POST', `/projets/${p.id}/plans`, { token, form: formFichier('plan', PDF, 'application/pdf', 'p.pdf') })).data;
  await api('POST', `/plans/${plan.id}/analyse`, { token });
  const d = (await api('POST', '/devis', { token, body: { plan_id: plan.id } })).data;
  return { token, d };
}

test('montant en lettres', () => {
  assert.equal(montantEnLettres(1234.5), 'mille deux cent trente-quatre dirhams et cinquante centimes');
  assert.equal(montantEnLettres(71), 'soixante et onze dirhams');
  assert.equal(montantEnLettres(80), 'quatre-vingts dirhams');
  assert.equal(montantEnLettres(1000000), 'un million de dirhams');
  assert.equal(montantEnLettres(200300.01), 'deux cent mille trois cents dirhams et un centime');
});

test('relance d’un devis envoyé', async () => {
  const { api } = ctx;
  const { token, d } = await devisAccepte();
  assert.equal((await api('POST', `/devis/${d.id}/relance`, { token })).status, 409, 'brouillon : pas de relance');
  await api('PUT', `/devis/${d.id}`, { token, body: { statut: 'envoye' } });
  let det = (await api('GET', `/devis/${d.id}`, { token })).data;
  assert.ok(det.date_envoi);
  // envoyé il y a 10 jours → à relancer
  getDb().prepare("UPDATE devis SET date_envoi = datetime('now', '-10 days') WHERE id = ?").run(d.id);
  let liste = (await api('GET', '/devis?a_relancer=1', { token })).data;
  assert.equal(liste.length, 1);
  assert.equal(liste[0].a_relancer, true);
  const r = await api('POST', `/devis/${d.id}/relance`, { token });
  assert.equal(r.status, 200);
  assert.match(r.data.message, /Bonjour Karim Tazi/);
  assert.equal(r.data.telephone, '0661000000');
  assert.equal(r.data.devis.nb_relances, 1);
  liste = (await api('GET', '/devis?a_relancer=1', { token })).data;
  assert.equal(liste.length, 0, 'relancé aujourd’hui : plus à relancer');
});

test('facturation : acomptes, solde, paiements, annulation, PDF', async () => {
  const { api } = ctx;
  const { token, d } = await devisAccepte();
  assert.equal((await api('POST', `/devis/${d.id}/factures`, { token, body: { type: 'totale' } })).status, 409, 'devis non accepté');
  await api('PUT', `/devis/${d.id}`, { token, body: { statut: 'accepte' } });

  const a1 = await api('POST', `/devis/${d.id}/factures`, { token, body: { type: 'acompte', pourcentage: 30, echeance_jours: 15 } });
  assert.equal(a1.status, 201);
  assert.match(a1.data.numero, /^F-\d{4}-0001$/);
  assert.equal(a1.data.total_ht, Math.round(d.total_ht * 30) / 100);
  assert.equal(a1.data.client_nom, 'Karim Tazi');
  assert.match(a1.data.lignes[0].designation, /Acompte de 30 %/);

  assert.equal((await api('POST', `/devis/${d.id}/factures`, { token, body: { type: 'totale' } })).status, 409, 'totale impossible après acompte');
  assert.equal((await api('POST', `/devis/${d.id}/factures`, { token, body: { type: 'acompte', pourcentage: 80 } })).status, 400, 'dépasse 100 %');
  // le devis facturé est verrouillé
  assert.equal((await api('PUT', `/devis/${d.id}`, { token, body: { lignes: [] } })).status, 409);
  assert.equal((await api('PUT', `/devis/${d.id}`, { token, body: { statut: 'refuse' } })).status, 409);
  assert.equal((await api('PUT', `/devis/${d.id}`, { token, body: { notes: 'ok' } })).status, 200, 'les notes restent modifiables');
  assert.equal((await api('DELETE', `/devis/${d.id}`, { token })).status, 409);

  // paiements
  assert.equal((await api('POST', `/factures/${a1.data.id}/paiements`, { token, body: { montant: a1.data.total_ttc + 1, mode: 'virement' } })).status, 400);
  assert.equal((await api('POST', `/factures/${a1.data.id}/paiements`, { token, body: { montant: 100, mode: 'bitcoin' } })).status, 400);
  let f = (await api('POST', `/factures/${a1.data.id}/paiements`, { token, body: { montant: 1000, mode: 'cheque', reference: 'CHQ 123', date_paiement: '2026-11-30' } })).data;
  assert.equal(f.statut, 'emise');
  assert.equal(f.reste, Math.round((a1.data.total_ttc - 1000) * 100) / 100);
  f = (await api('POST', `/factures/${a1.data.id}/paiements`, { token, body: { montant: f.reste, mode: 'virement' } })).data;
  assert.equal(f.statut, 'payee');
  assert.equal(f.reste, 0);
  assert.equal((await api('POST', `/factures/${a1.data.id}/annuler`, { token })).status, 409, 'paiements présents');
  f = (await api('DELETE', `/factures/${a1.data.id}/paiements/${f.paiements[1].id}`, { token })).data;
  assert.equal(f.statut, 'emise', 'statut recalculé');

  // solde
  const solde = await api('POST', `/devis/${d.id}/factures`, { token, body: { type: 'acompte', pourcentage: 70 } });
  assert.match(solde.data.lignes[0].designation, /^Solde de 70 %/);
  assert.equal((await api('GET', `/devis/${d.id}`, { token })).data.pourcentage_facture, 100);
  assert.equal((await api('POST', `/devis/${d.id}/factures`, { token, body: { type: 'acompte', pourcentage: 1 } })).status, 409);

  // annulation libère le pourcentage
  assert.equal((await api('POST', `/factures/${solde.data.id}/annuler`, { token })).data.statut, 'annulee');
  assert.equal((await api('GET', `/devis/${d.id}`, { token })).data.pourcentage_facture, 30);

  // liste, résumé, retard
  getDb().prepare("UPDATE factures SET date_echeance = date('now', '-3 days') WHERE id = ?").run(a1.data.id);
  const l = (await api('GET', '/factures', { token })).data;
  assert.equal(l.factures.length, 2);
  assert.equal(l.resume.encaisse, 1000);
  assert.ok(l.resume.en_retard > 0);
  assert.equal((await api('GET', '/factures?statut=retard', { token })).data.factures.length, 1);
  assert.equal((await api('GET', '/factures?statut=annulee', { token })).data.factures.length, 1);

  const pdf = await api('GET', `/factures/${a1.data.id}/pdf`, { token });
  assert.equal(pdf.headers.get('content-type'), 'application/pdf');
  assert.equal(pdf.data.subarray(0, 5).toString(), '%PDF-');

  const autre = await ctx.inscrire();
  assert.equal((await api('GET', `/factures/${a1.data.id}`, { token: autre })).status, 404);
  assert.equal((await api('POST', `/factures/${a1.data.id}/paiements`, { token: autre, body: { montant: 1, mode: 'cheque' } })).status, 404);
});

test('une base existante reçoit les nouvelles colonnes', () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mig-')), 'v1.sqlite');
  const ancienne = new Database(f);
  ancienne.exec("CREATE TABLE cabinets (id INTEGER PRIMARY KEY AUTOINCREMENT, nom TEXT NOT NULL, logo TEXT, adresse TEXT, telephone TEXT, ville TEXT, ice TEXT, email TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))); INSERT INTO cabinets (nom) VALUES ('Ancien');");
  ancienne.close();
  const db = openDb(f);
  const cols = db.prepare('PRAGMA table_info(cabinets)').all().map((c) => c.name);
  assert.ok(cols.includes('rib') && cols.includes('identifiant_fiscal'));
  assert.equal(db.prepare('SELECT nom FROM cabinets').get().nom, 'Ancien');
});
