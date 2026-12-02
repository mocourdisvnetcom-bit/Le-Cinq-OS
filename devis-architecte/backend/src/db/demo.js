// Crée un compte de démonstration rempli (clients, projets, plans analysés, devis, factures, paiements).
// Usage : npm --prefix backend run demo   (sans effet si le compte existe déjà ; --reset pour le recréer)
import PDFDocument from 'pdfkit';
import { createApp } from '../app.js';
import { getDb } from './index.js';
import { setClaudeClient } from '../services/analysePlan.js';

export const DEMO = { email: 'demo@devisarchi.ma', password: 'demo1234' };

/** Petit plan de rez-de-chaussée dessiné en PDF (pour que l'aperçu montre quelque chose). */
function planPdf(titre, pieces) {
  return new Promise((resolve) => {
    const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 40 });
    const chunks = []; doc.on('data', (c) => chunks.push(c)); doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.fontSize(16).text(titre, 40, 30).fontSize(9).fillColor('#666').text('Échelle 1/100 — cotes en mètres', 40, 52);
    const ox = 60, oy = 90, k = 28; // 1 m = 28 pt
    doc.lineWidth(4).strokeColor('#222');
    let x = 0;
    for (const p of pieces) {
      doc.rect(ox + x * k, oy, p.longueur_m * k, p.largeur_m * k).stroke();
      doc.fillColor('#222').fontSize(10).text(p.nom, ox + x * k + 6, oy + 8, { width: p.longueur_m * k - 12 });
      doc.fillColor('#666').fontSize(8).text(`${p.surface_m2} m²`, ox + x * k + 6, oy + 22);
      x += p.longueur_m;
    }
    doc.end();
  });
}

const PROJETS = [
  { client: { nom: 'Karim Tazi', adresse: '12 rue des Orangers, Souissi', ville: 'Rabat', telephone: '0661234567', email: 'karim.tazi@exemple.ma' },
    projet: { nom: 'Villa Tazi — Souissi', ville: 'Rabat', type_construction: 'villa', adresse: 'Lot 45, Souissi', surface_terrain: 600 },
    pieces: [['Séjour', 42, 7, 6], ['Cuisine', 14, 4, 3.5], ['Chambre 1', 16, 4, 4], ['Chambre 2', 14, 4, 3.5], ['Salle de bain', 7, 3, 2.3], ['Hall', 12, 4, 3]] },
  { client: { nom: 'Atlas Immo SARL', adresse: '45 bd Zerktouni', ville: 'Casablanca', telephone: '0522456789', email: 'contact@atlas-immo.ma', cin_ice: '002345678000056' },
    projet: { nom: 'Immeuble R+4 Maârif', ville: 'Casablanca', type_construction: 'immeuble', adresse: 'Rue Ibnou Mounir, Maârif', surface_terrain: 320 },
    pieces: [['Appartement A — séjour', 30, 6, 5], ['Appartement A — chambre', 13, 3.8, 3.4], ['Appartement A — cuisine', 9, 3, 3], ['Appartement A — SDB', 5, 2.5, 2], ['Palier', 10, 4, 2.5]] },
  { client: { nom: 'Nadia El Fassi', adresse: 'Avenue Mohammed V, Guéliz', ville: 'Marrakech', telephone: '0662987654' },
    projet: { nom: 'Boutique Guéliz', ville: 'Marrakech', type_construction: 'local_commercial', adresse: 'Avenue Mohammed V' },
    pieces: [['Espace de vente', 55, 10, 5.5], ['Réserve', 12, 4, 3], ['Toilettes', 4, 2, 2]] },
];

function analyse({ pieces }, titre) {
  const ps = pieces.map(([nom, surface_m2, longueur_m, largeur_m]) => ({ nom, niveau: 'RDC', surface_m2, longueur_m, largeur_m }));
  const L = ps.reduce((t, p) => t + p.longueur_m, 0), l = Math.max(...ps.map((p) => p.largeur_m));
  return {
    titre, echelle: '1/100', hauteur_sous_plafond_m: 3, pieces: ps,
    murs: [{ designation: 'Façades', type: 'exterieur', longueur_m: Math.round(2 * (L + l)), epaisseur_cm: 20 },
      { designation: 'Cloisons', type: 'interieur', longueur_m: Math.round(l * (ps.length - 1) + L / 2), epaisseur_cm: 10 }],
    portes: ps.length + 1, fenetres: Math.max(2, ps.length), confiance: 'haute',
    remarques: ['Analyse de démonstration (aucun appel à l’IA).'],
  };
}

const moisAvant = (k, jour = 10) => { const d = new Date(); d.setUTCDate(jour); d.setUTCMonth(d.getUTCMonth() - k); return d.toISOString().slice(0, 10); };

export async function creerDemo({ reset = false } = {}) {
  const db = getDb();
  const existant = db.prepare('SELECT cabinet_id FROM users WHERE email = ?').get(DEMO.email);
  if (existant && !reset) return { cree: false };
  if (existant) {
    const cab = existant.cabinet_id;
    db.transaction(() => {
      db.prepare('DELETE FROM factures WHERE cabinet_id = ?').run(cab);
      db.prepare('DELETE FROM cabinets WHERE id = ?').run(cab);
    })();
  }

  const server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  let token;
  const api = async (method, chemin, body, form) => {
    const res = await fetch(base + chemin, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, body: form || (body ? JSON.stringify(body) : undefined) });
    const data = await res.json();
    if (res.status >= 400) throw new Error(`${method} ${chemin} : ${data.error}`);
    return data;
  };
  let courante;
  setClaudeClient({ beta: { messages: { create: async () => ({ model: 'demo', stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(courante) }] }) } } });
  try {
    token = (await api('POST', '/auth/register', { email: DEMO.email, password: DEMO.password, nom: 'Yasmine Benjelloun', cabinet_nom: 'Atelier Benjelloun Architectes' })).token;
    await api('PUT', '/cabinet', { adresse: '18 avenue Hassan II', ville: 'Rabat', telephone: '0537700000', email: DEMO.email,
      ice: '001234567000089', identifiant_fiscal: '12345678', rc: '98765 Rabat', patente: '35123456', rib: '011 810 0000123456789012 34' });
    await api('POST', '/abonnement', { formule: 'cabinet' });
    const devis = [];
    for (const def of PROJETS) {
      const c = await api('POST', '/clients', def.client);
      const p = await api('POST', '/projets', { ...def.projet, client_id: c.id });
      const titre = `Plan RDC — ${def.projet.nom}`;
      const f = new FormData();
      f.append('plan', new Blob([await planPdf(titre, analyse(def, titre).pieces)], { type: 'application/pdf' }), 'plan-rdc.pdf');
      const plan = await api('POST', `/projets/${p.id}/plans`, null, f);
      courante = analyse(def, titre);
      await api('POST', `/plans/${plan.id}/analyse`);
      devis.push(await api('POST', '/devis', { plan_id: plan.id }));
    }
    const [villa, immeuble, boutique] = devis;
    // Villa : acceptée, facture totale, payée en plusieurs fois depuis 8 mois
    await api('PUT', `/devis/${villa.id}`, { statut: 'accepte' });
    const f1 = await api('POST', `/devis/${villa.id}/factures`, { type: 'totale', echeance_jours: 30 });
    db.prepare('UPDATE factures SET date_facture = ? WHERE id = ?').run(moisAvant(8, 5), f1.id);
    for (const [k, part] of [[8, 0.3], [6, 0.2], [4, 0.15], [2, 0.1], [1, 0.1], [0, 0.08]]) {
      await api('POST', `/factures/${f1.id}/paiements`, { montant: Math.round(f1.total_ttc * part), mode: k % 2 ? 'cheque' : 'virement', reference: k % 2 ? `CHQ ${4500 + k}` : '', date_paiement: k === 0 ? new Date().toISOString().slice(0, 10) : moisAvant(k) });
    }
    // Immeuble : accepté, acompte de 30 % en retard, partiellement payé
    await api('PUT', `/devis/${immeuble.id}`, { statut: 'accepte' });
    const f2 = await api('POST', `/devis/${immeuble.id}/factures`, { type: 'acompte', pourcentage: 30, echeance_jours: 15 });
    db.prepare("UPDATE factures SET date_facture = date('now', '-35 days'), date_echeance = date('now', '-20 days') WHERE id = ?").run(f2.id);
    await api('POST', `/factures/${f2.id}/paiements`, { montant: Math.round(f2.total_ttc * 0.4), mode: 'virement', date_paiement: moisAvant(1, 2) });
    // Boutique : envoyée il y a 12 jours, à relancer
    await api('PUT', `/devis/${boutique.id}`, { statut: 'envoye' });
    db.prepare("UPDATE devis SET date_envoi = datetime('now', '-12 days'), date_devis = date('now', '-12 days') WHERE id = ?").run(boutique.id);
    return { cree: true };
  } finally {
    setClaudeClient(null);
    server.close();
  }
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  creerDemo({ reset: process.argv.includes('--reset') })
    .then(({ cree }) => console.log(cree ? `Compte de démonstration créé : ${DEMO.email} / ${DEMO.password}` : `Compte de démonstration déjà présent : ${DEMO.email} / ${DEMO.password}`))
    .catch((e) => { console.error('Échec de la création de la démo :', e.message); process.exit(1); });
}
