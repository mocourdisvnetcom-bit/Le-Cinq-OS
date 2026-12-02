import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { demarrer, PNG, PDF, formFichier } from './helpers.js';

let ctx;
before(async () => { ctx = await demarrer(); });
after(() => ctx.close());

async function projet(token) {
  const { api } = ctx;
  const c = (await api('POST', '/clients', { token, body: { nom: 'Client' } })).data;
  return (await api('POST', '/projets', { token, body: { nom: 'P', ville: 'Rabat', type_construction: 'villa', client_id: c.id } })).data;
}

test('import, aperçu et suppression d’un plan', async () => {
  const { api, inscrire } = ctx;
  const token = await inscrire();
  const p = await projet(token);

  const up = await api('POST', `/projets/${p.id}/plans`, { token, form: formFichier('plan', PDF, 'application/pdf', 'RDC villa.pdf') });
  assert.equal(up.status, 201);
  assert.equal(up.data.nom_original, 'RDC villa.pdf');
  assert.equal(up.data.mime_type, 'application/pdf');
  assert.equal(up.data.fichier, undefined, 'le nom de stockage n’est jamais exposé');

  const img = await api('POST', `/projets/${p.id}/plans`, { token, form: formFichier('plan', PNG, 'image/png', 'etage.png') });
  assert.equal(img.status, 201);

  const liste = await api('GET', `/projets/${p.id}/plans`, { token });
  assert.equal(liste.data.length, 2);
  assert.equal((await api('GET', `/projets/${p.id}`, { token })).data.nb_plans, 2);

  const f = await api('GET', `/plans/${up.data.id}/fichier`, { token });
  assert.equal(f.status, 200);
  assert.equal(f.headers.get('content-type'), 'application/pdf');
  assert.equal(f.headers.get('x-content-type-options'), 'nosniff');
  assert.ok(f.data.equals(PDF));

  // fichier stocké avec un nom aléatoire, hors de toute route statique
  const stockes = fs.readdirSync(path.join(process.env.UPLOAD_DIR, 'plans'));
  assert.ok(stockes.every((n) => /^[0-9a-f-]{36}\.(pdf|png|jpg)$/.test(n)));

  assert.equal((await api('DELETE', `/plans/${img.data.id}`, { token })).status, 204);
  assert.equal((await api('GET', `/plans/${img.data.id}/fichier`, { token })).status, 404);
});

test('refus des fichiers non conformes et des accès étrangers', async () => {
  const { api, inscrire } = ctx;
  const token = await inscrire();
  const p = await projet(token);
  const avant = fs.readdirSync(path.join(process.env.UPLOAD_DIR, 'plans')).length;

  const exe = await api('POST', `/projets/${p.id}/plans`, { token, form: formFichier('plan', Buffer.from('MZ...'), 'application/x-msdownload', 'virus.exe') });
  assert.equal(exe.status, 400);
  const fauxPdf = await api('POST', `/projets/${p.id}/plans`, { token, form: formFichier('plan', Buffer.from('<script>alert(1)</script>'), 'application/pdf', 'plan.pdf') });
  assert.equal(fauxPdf.status, 400);
  assert.equal(fs.readdirSync(path.join(process.env.UPLOAD_DIR, 'plans')).length, avant, 'aucun fichier rejeté ne reste sur le disque');
  assert.equal((await api('POST', `/projets/${p.id}/plans`, { token, form: new FormData() })).status, 400);

  const ok = await api('POST', `/projets/${p.id}/plans`, { token, form: formFichier('plan', PNG, 'image/png', 'a.png') });
  const autre = await inscrire();
  assert.equal((await api('GET', `/plans/${ok.data.id}/fichier`, { token: autre })).status, 404);
  assert.equal((await api('DELETE', `/plans/${ok.data.id}`, { token: autre })).status, 404);
  assert.equal((await api('POST', `/projets/${p.id}/plans`, { token: autre, form: formFichier('plan', PNG, 'image/png', 'a.png') })).status, 404);
  assert.equal((await api('GET', `/plans/${ok.data.id}/fichier`)).status, 401);

  // la suppression du projet efface aussi les fichiers
  await api('DELETE', `/projets/${p.id}`, { token });
  assert.equal(fs.readdirSync(path.join(process.env.UPLOAD_DIR, 'plans')).length, avant);
});
