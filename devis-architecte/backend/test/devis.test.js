import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { demarrer, PNG, PDF, formFichier } from './helpers.js';
import { setClaudeClient } from '../src/services/analysePlan.js';
import { calculerQuantites } from '../src/services/metre.js';

const ANALYSE = {
  titre: 'RDC', echelle: '1/100', hauteur_sous_plafond_m: 3,
  pieces: [['Séjour', 6, 6], ['Chambre 1', 6, 3], ['Chambre 2', 6, 3], ['Cuisine', 4, 4], ['SDB', 4, 4], ['Hall', 4, 4]]
    .map(([nom, l, w]) => ({ nom, niveau: 'RDC', surface_m2: l * w, longueur_m: l, largeur_m: w })),
  murs: [{ designation: 'Façades', type: 'exterieur', longueur_m: 44, epaisseur_cm: 20 }, { designation: 'Cloisons', type: 'interieur', longueur_m: 28, epaisseur_cm: 10 }],
  portes: 6, fenetres: 5, confiance: 'haute', remarques: [],
};

let ctx;
before(async () => { ctx = await demarrer(); });
after(() => ctx.close());
afterEach(() => setClaudeClient(null));

test('calcul des quantités : ratios et multiplication par niveaux', () => {
  const { lignes, hypotheses } = calculerQuantites(ANALYSE, { type_construction: 'villa', niveaux: 1 });
  const q = Object.fromEntries(lignes.map((l) => [l.code, l.quantite]));
  assert.equal(hypotheses.surface_habitable_m2, 120);
  assert.equal(q['RV-POS'], 120);
  assert.equal(q['ME-PEN'], 1);
  assert.equal(q['ME-PIN'], 5);
  assert.equal(q['ME-FEN'], 5);
  assert.equal(q['PB-SAN'], 3);              // une SDB
  assert.equal(q['EL-PTS'], 24);             // 120 / 5
  // murs ext : 44 × 3 − 5 fenêtres × 1,5 − porte d'entrée 2,64 = 121,86 m²
  assert.ok(Math.abs(q['MA-ENE'] - 121.86) < 0.01);
  const deux = Object.fromEntries(calculerQuantites(ANALYSE, { niveaux: 2 }).lignes.map((l) => [l.code, l.quantite]));
  assert.equal(deux['RV-POS'], 240);
  assert.ok(Math.abs(deux['ET-TOI'] - q['ET-TOI']) < 1e-9, 'une seule toiture quel que soit le nombre de niveaux');
});

test('du plan analysé au devis PDF', async () => {
  setClaudeClient({ beta: { messages: { create: async () => ({ model: 'claude-opus-5-5', stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(ANALYSE) }] }) } } });
  const { api, inscrire } = ctx;
  const token = await inscrire();
  await api('POST', '/cabinet/logo', { token, form: formFichier('logo', PNG, 'image/png', 'l.png') });
  const c = (await api('POST', '/clients', { token, body: { nom: 'Karim Tazi' } })).data;
  const p = (await api('POST', '/projets', { token, body: { nom: 'Villa Tazi', ville: 'Casablanca', type_construction: 'villa', client_id: c.id } })).data;
  const plan = (await api('POST', `/projets/${p.id}/plans`, { token, form: formFichier('plan', PDF, 'application/pdf', 'p.pdf') })).data;

  assert.equal((await api('GET', `/plans/${plan.id}/quantites`, { token })).status, 400, 'pas de quantités sans analyse');
  await api('POST', `/plans/${plan.id}/analyse`, { token });

  const qte = await api('GET', `/plans/${plan.id}/quantites?niveaux=1`, { token });
  assert.equal(qte.status, 200);
  assert.equal(qte.data.hypotheses.ville_tarif, 'Casablanca');
  const ciment = qte.data.lignes.find((l) => l.code === 'GO-CIM');
  assert.equal(ciment.prix_unitaire, 82.68);
  assert.ok(Number.isInteger(ciment.quantite), 'sacs entiers');

  // prix personnalisé du cabinet
  const perso = await api('PUT', '/materiaux/GO-CIM', { token, body: { ville: 'Casablanca', prix: 90 } });
  assert.equal(perso.data.prix, 90);
  assert.equal(perso.data.personnalise, true);

  const d = await api('POST', '/devis', { token, body: { plan_id: plan.id, niveaux: 1 } });
  assert.equal(d.status, 201);
  assert.match(d.data.numero, /^D-\d{4}-0001$/);
  assert.equal(d.data.lignes.find((l) => l.designation.startsWith('Ciment')).prix_unitaire, 90);
  assert.ok(d.data.total_ht > 100000);
  assert.equal(d.data.total_tva, Math.round(d.data.total_ht * 20) / 100);

  // modification des lignes et de la TVA
  const lignes = d.data.lignes.slice(0, 2).map((l) => ({ ...l }));
  lignes.push({ lot: 'Divers', designation: 'Nettoyage de fin de chantier', unite: 'forfait', quantite: 1, prix_unitaire: 3000 });
  const maj = await api('PUT', `/devis/${d.data.id}`, { token, body: { lignes, taux_tva: 10, statut: 'envoye' } });
  assert.equal(maj.status, 200);
  assert.equal(maj.data.lignes.length, 3);
  const ht = Math.round(lignes.reduce((s, l) => s + l.quantite * l.prix_unitaire, 0) * 100) / 100;
  assert.equal(maj.data.total_ht, ht);
  assert.equal(maj.data.total_ttc, Math.round(ht * 110) / 100);
  assert.equal((await api('PUT', `/devis/${d.data.id}`, { token, body: { lignes: [{ designation: '', quantite: 1, prix_unitaire: 1 }] } })).status, 400);

  const pdf = await api('GET', `/devis/${d.data.id}/pdf`, { token });
  assert.equal(pdf.headers.get('content-type'), 'application/pdf');
  assert.equal(pdf.data.subarray(0, 5).toString(), '%PDF-');

  const autre = await inscrire();
  assert.equal((await api('GET', `/devis/${d.data.id}`, { token: autre })).status, 404);
  assert.equal((await api('GET', '/devis', { token: autre })).data.length, 0);
  assert.equal((await api('GET', `/devis?projet_id=${p.id}`, { token })).data.length, 1);

  const second = await api('POST', '/devis', { token, body: { plan_id: plan.id, niveaux: 2 } });
  assert.match(second.data.numero, /-0002$/);
  assert.equal((await api('DELETE', `/devis/${d.data.id}`, { token })).status, 204);
  const troisieme = await api('POST', '/devis', { token, body: { plan_id: plan.id } });
  assert.match(troisieme.data.numero, /-0003$/, 'pas de réutilisation de numéro après suppression');
});
