import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { demarrer, PNG, PDF, formFichier } from './helpers.js';
import { blocFichier, normaliserAnalyse, setClaudeClient } from '../src/services/analysePlan.js';

const REPONSE = {
  titre: 'Plan RDC', echelle: '1/100', hauteur_sous_plafond_m: 3,
  pieces: [
    { nom: 'Séjour', niveau: 'RDC', surface_m2: 36, longueur_m: 6, largeur_m: 6 },
    { nom: 'Chambre 1', niveau: 'RDC', surface_m2: 18.004, longueur_m: 6, largeur_m: 3 },
  ],
  murs: [
    { designation: 'Façade nord', type: 'exterieur', longueur_m: 12, epaisseur_cm: 20 },
    { designation: 'Façade sud', type: 'exterieur', longueur_m: 12, epaisseur_cm: 20 },
    { designation: 'Cloisons', type: 'interieur', longueur_m: 25.5, epaisseur_cm: 10 },
  ],
  portes: 6, fenetres: 5, confiance: 'haute', remarques: ['Cotes lisibles'],
};

function faux(reponse = { stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(REPONSE) }] }) {
  const appels = [];
  return {
    appels,
    beta: { messages: { create: async (params) => { appels.push(params); return { model: 'claude-opus-5-5', usage: { input_tokens: 1000, output_tokens: 300 }, ...reponse }; } } },
  };
}

let ctx;
before(async () => { ctx = await demarrer(); });
after(() => ctx.close());
afterEach(() => setClaudeClient(null));

async function planDe(token, buffer = PDF, type = 'application/pdf', nom = 'plan.pdf') {
  const { api } = ctx;
  const c = (await api('POST', '/clients', { token, body: { nom: 'C' } })).data;
  const p = (await api('POST', '/projets', { token, body: { nom: 'P', ville: 'Marrakech', type_construction: 'villa', client_id: c.id } })).data;
  return (await api('POST', `/projets/${p.id}/plans`, { token, form: formFichier('plan', buffer, type, nom) })).data;
}

test('sans clé API : erreur 503 explicite et statut « erreur »', async () => {
  const token = await ctx.inscrire();
  const plan = await planDe(token);
  const r = await ctx.api('POST', `/plans/${plan.id}/analyse`, { token });
  assert.equal(r.status, 503);
  assert.match(r.data.error, /ANTHROPIC_API_KEY/);
  assert.equal((await ctx.api('GET', `/plans/${plan.id}`, { token })).data.analyse_statut, 'erreur');
});

test('analyse d’un PDF : requête envoyée à Claude et résultat normalisé', async () => {
  const f = faux(); setClaudeClient(f);
  const token = await ctx.inscrire();
  const plan = await planDe(token);
  const r = await ctx.api('POST', `/plans/${plan.id}/analyse`, { token });
  assert.equal(r.status, 200, JSON.stringify(r.data));

  const req = f.appels[0];
  assert.equal(req.model, 'claude-opus-5-5');
  assert.equal(req.output_config.format.type, 'json_schema');
  assert.equal(req.fallbacks, 'default');
  assert.equal(req.messages[0].content[0].type, 'document');
  assert.equal(req.messages[0].content[0].source.media_type, 'application/pdf');
  assert.match(req.messages[0].content[1].text, /villa à Marrakech/);

  const a = r.data.analyse;
  assert.equal(r.data.analyse_statut, 'terminee');
  assert.equal(a.source, 'ia');
  assert.equal(a.pieces[1].surface_m2, 18);
  assert.deepEqual(a.totaux, { surface_m2: 54, murs_exterieurs_ml: 24, murs_interieurs_ml: 25.5 });
  assert.equal(a.portes, 6);
  assert.equal(a.fenetres, 5);
});

test('corrections de l’utilisateur', async () => {
  setClaudeClient(faux());
  const token = await ctx.inscrire();
  const plan = await planDe(token);
  const a = (await ctx.api('POST', `/plans/${plan.id}/analyse`, { token })).data.analyse;
  a.pieces.push({ nom: 'Cuisine', niveau: 'RDC', surface_m2: '16', longueur_m: 4, largeur_m: 4 });
  a.pieces[0].surface_m2 = -5; // valeur négative → ramenée à 0
  a.portes = 7;
  const r = await ctx.api('PUT', `/plans/${plan.id}/analyse`, { token, body: a });
  assert.equal(r.status, 200);
  assert.equal(r.data.analyse.source, 'corrigee');
  assert.equal(r.data.analyse.modele, 'claude-opus-5-5');
  assert.equal(r.data.analyse.pieces[0].surface_m2, 0);
  assert.equal(r.data.analyse.totaux.surface_m2, 34);
  assert.equal(r.data.analyse.portes, 7);
  // persistance
  assert.equal((await ctx.api('GET', `/plans/${plan.id}`, { token })).data.analyse.portes, 7);
  // un autre cabinet ne peut ni lire ni corriger
  const autre = await ctx.inscrire();
  assert.equal((await ctx.api('PUT', `/plans/${plan.id}/analyse`, { token: autre, body: a })).status, 404);
  assert.equal((await ctx.api('POST', `/plans/${plan.id}/analyse`, { token: autre })).status, 404);
});

test('refus du modèle et réponse tronquée', async () => {
  const token = await ctx.inscrire();
  const plan = await planDe(token, PNG, 'image/png', 'p.png');
  setClaudeClient(faux({ stop_reason: 'refusal', content: [] }));
  assert.equal((await ctx.api('POST', `/plans/${plan.id}/analyse`, { token })).status, 422);
  setClaudeClient(faux({ stop_reason: 'max_tokens', content: [{ type: 'text', text: '{"tit' }] }));
  assert.equal((await ctx.api('POST', `/plans/${plan.id}/analyse`, { token })).status, 422);
  const p = (await ctx.api('GET', `/plans/${plan.id}`, { token })).data;
  assert.equal(p.analyse_statut, 'erreur');
  assert.match(p.analyse_erreur, /tronquée/);
});

test('une seule analyse à la fois par plan', async () => {
  let liberer;
  setClaudeClient({ beta: { messages: { create: () => new Promise((r) => { liberer = () => r({ model: 'm', stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(REPONSE) }] }); }) } } });
  const token = await ctx.inscrire();
  const plan = await planDe(token);
  const premiere = ctx.api('POST', `/plans/${plan.id}/analyse`, { token });
  while (!liberer) await new Promise((r) => setTimeout(r, 10));
  assert.equal((await ctx.api('POST', `/plans/${plan.id}/analyse`, { token })).status, 409);
  liberer();
  assert.equal((await premiere).status, 200);
});

test('les grandes images sont réduites sous la limite de l’API', async () => {
  const grande = await sharp({ create: { width: 9000, height: 6000, channels: 3, background: '#ffffff' } })
    .composite([{ input: Buffer.from('<svg width="9000" height="6000"><rect x="100" y="100" width="8800" height="5800" fill="none" stroke="black" stroke-width="20"/></svg>') }])
    .png().toBuffer();
  const bloc = await blocFichier(grande, 'image/png');
  const meta = await sharp(Buffer.from(bloc.source.data, 'base64')).metadata();
  assert.ok(Math.max(meta.width, meta.height) <= 4000);
  assert.ok(bloc.source.data.length < 5 * 1024 * 1024);
  const petite = await blocFichier(PNG, 'image/png');
  assert.equal(petite.source.data, PNG.toString('base64'), 'une petite image est envoyée telle quelle');
});

test('normaliserAnalyse rejette les entrées absurdes', () => {
  assert.throws(() => normaliserAnalyse(null));
  const n = normaliserAnalyse({ pieces: [{ surface_m2: 'abc' }], murs: [{ type: 'bizarre', longueur_m: 3 }], portes: -2, confiance: 'totale' });
  assert.equal(n.pieces[0].surface_m2, 0);
  assert.equal(n.murs[0].type, 'exterieur');
  assert.equal(n.portes, 0);
  assert.equal(n.confiance, 'faible');
  const vide = normaliserAnalyse({ pieces: [{ nom: 'Terrasse', surface_m2: 20, longueur_m: null, largeur_m: '' }] });
  assert.equal(vide.pieces[0].longueur_m, null);
  assert.equal(vide.pieces[0].largeur_m, null);
});
