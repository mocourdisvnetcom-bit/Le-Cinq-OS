import fs from 'node:fs';
import PDFDocument from 'pdfkit';
import { cheminStocke } from './fichiers.js';
import { montantEnLettres } from './lettres.js';

// Formatage sans espaces insécables fines (non couvertes par les polices PDF standard)
const nb = (n, d = 2) => {
  const [e, f] = Math.abs(Number(n || 0)).toFixed(d).split('.');
  return `${n < 0 ? '-' : ''}${e.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}${d ? `,${f}` : ''}`;
};
const qte = (n) => (Number.isInteger(Number(n)) ? nb(n, 0) : nb(n, 2));
// Les polices PDF standard (WinAnsi) ne couvrent pas tous les caractères : on remplace les autres.
const REMPLACE = { '≈': '~', '≤': '<=', '≥': '>=', ' ': ' ', ' ': ' ', '→': '->', '⌀': 'Ø' };
const txt = (s) => String(s ?? '').replace(/[^\x09\x0a\x0d\x20-\x7e\xa0-\xff€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]/g, (c) => REMPLACE[c] ?? '?');
const date = (s) => new Date(s).toLocaleDateString('fr-FR');
const TYPES = { villa: 'Villa', immeuble: 'Immeuble', local_commercial: 'Local commercial' };
const MODES = { virement: 'virement', cheque: 'chèque', especes: 'espèces', effet: 'effet', carte: 'carte' };
const ACCENT = '#b5562d';

const mentionsCabinet = (c) => [c.ice && `ICE ${c.ice}`, c.identifiant_fiscal && `IF ${c.identifiant_fiscal}`, c.rc && `RC ${c.rc}`, c.patente && `Patente ${c.patente}`]
  .filter(Boolean).join(' — ');

/**
 * Document commercial générique (devis ou facture).
 * d = { titre, numero, infos[], client{nom,lignes[]}, projet{nom,lignes[]}, lignes[], taux_tva, total_ht, total_tva, total_ttc,
 *       enLettres?, apresTotaux?[], notes?, signature?, rib? }
 */
function genererPdf(d, cabinet) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40, bufferPages: true, info: { Title: `${d.titre} ${d.numero}`, Author: txt(cabinet.nom) } });
    const morceaux = [];
    doc.on('data', (c) => morceaux.push(c));
    doc.on('end', () => resolve(Buffer.concat(morceaux)));
    doc.on('error', reject);

    const W = doc.page.width - 80;
    let x = 40;
    if (cabinet.logo && !cabinet.logo.endsWith('.webp')) {
      try {
        const p = cheminStocke('logos', cabinet.logo);
        if (fs.existsSync(p)) { doc.image(p, 40, 40, { fit: [110, 60] }); x = 165; }
      } catch { /* logo illisible : ignoré */ }
    }
    doc.fillColor('#000').font('Helvetica-Bold').fontSize(14).text(txt(cabinet.nom), x, 42, { width: W - (x - 40) - 150 });
    doc.font('Helvetica').fontSize(9).fillColor('#444');
    [cabinet.adresse, cabinet.ville, cabinet.telephone && `Tél. ${cabinet.telephone}`, cabinet.email, mentionsCabinet(cabinet)]
      .filter(Boolean).forEach((l) => doc.text(txt(l), x, undefined, { width: W - (x - 40) - 150 }));

    doc.font('Helvetica-Bold').fontSize(20).fillColor(ACCENT).text(d.titre, 40, 42, { width: W, align: 'right' });
    doc.font('Helvetica').fontSize(9).fillColor('#444');
    [`N° ${d.numero}`, ...d.infos].forEach((l) => doc.text(txt(l), 40, undefined, { width: W, align: 'right' }));

    // Client et projet
    let y = Math.max(140, doc.y + 15);
    const bloc = (bx, titre, b) => {
      doc.roundedRect(bx, y, W / 2 - 8, 78, 4).fillAndStroke('#f6f5f1', '#dedad0');
      doc.fillColor('#888').font('Helvetica').fontSize(8).text(titre, bx + 10, y + 8);
      doc.fillColor('#000').font('Helvetica-Bold').fontSize(10).text(txt(b.nom), bx + 10, y + 20, { width: W / 2 - 28 });
      doc.font('Helvetica').fontSize(9).fillColor('#333');
      b.lignes.filter(Boolean).slice(0, 3).forEach((l) => doc.text(txt(l), bx + 10, undefined, { width: W / 2 - 28 }));
    };
    bloc(40, 'CLIENT', d.client);
    bloc(48 + W / 2, 'PROJET', d.projet);

    // Tableau
    y += 95;
    const cols = [
      { t: 'Désignation', w: W - 285, a: 'left' }, { t: 'Unité', w: 40, a: 'center' }, { t: 'Quantité', w: 65, a: 'right' },
      { t: 'P.U. HT (DH)', w: 85, a: 'right' }, { t: 'Total HT (DH)', w: 95, a: 'right' },
    ];
    const entete = () => {
      doc.rect(40, y, W, 20).fill(ACCENT);
      let cx = 40;
      doc.fillColor('#fff').font('Helvetica-Bold').fontSize(8.5);
      cols.forEach((c) => { doc.text(c.t, cx + 5, y + 6, { width: c.w - 10, align: c.a }); cx += c.w; });
      y += 20;
    };
    const sautSiBesoin = (h) => { if (y + h > doc.page.height - 60) { doc.addPage(); y = 40; entete(); } };
    entete();

    let lotCourant = null; let sousTotal = 0;
    const ligneSousTotal = () => {
      if (lotCourant === null) return;
      sautSiBesoin(16);
      doc.font('Helvetica-Oblique').fontSize(8.5).fillColor('#555')
        .text(`Sous-total ${lotCourant}`, 45, y + 4, { width: W - 110 }).text(nb(sousTotal), 40 + W - 95, y + 4, { width: 90, align: 'right' });
      y += 16;
    };
    d.lignes.forEach((l) => {
      const lot = txt(l.lot || 'Divers');
      if (lot !== lotCourant) {
        ligneSousTotal();
        sautSiBesoin(36);
        lotCourant = lot; sousTotal = 0;
        doc.rect(40, y, W, 18).fill('#f0eee8');
        doc.fillColor('#000').font('Helvetica-Bold').fontSize(9).text(lot.toUpperCase(), 45, y + 5);
        y += 18;
      }
      doc.font('Helvetica').fontSize(8.5);
      const h = Math.max(16, doc.heightOfString(txt(l.designation), { width: cols[0].w - 10 }) + 8);
      sautSiBesoin(h);
      const vals = [txt(l.designation), txt(l.unite), qte(l.quantite), nb(l.prix_unitaire), nb(l.total)];
      let cx = 40;
      doc.fillColor('#222');
      cols.forEach((c, i) => { doc.text(vals[i], cx + 5, y + 4, { width: c.w - 10, align: c.a }); cx += c.w; });
      doc.moveTo(40, y + h).lineTo(40 + W, y + h).lineWidth(0.5).strokeColor('#e5e1d8').stroke();
      y += h; sousTotal += l.total;
    });
    ligneSousTotal();

    // Totaux
    sautSiBesoin(90);
    y += 10;
    const tx = 40 + W - 230;
    [['Total HT', d.total_ht], [`TVA ${nb(d.taux_tva, d.taux_tva % 1 ? 2 : 0)} %`, d.total_tva]].forEach(([l, v]) => {
      doc.font('Helvetica').fontSize(10).fillColor('#222').text(l, tx, y).text(`${nb(v)} DH`, tx, y, { width: 230, align: 'right' });
      y += 16;
    });
    doc.rect(tx - 6, y - 2, 236, 22).fill(ACCENT);
    doc.font('Helvetica-Bold').fontSize(11).fillColor('#fff').text('Total TTC', tx, y + 4).text(`${nb(d.total_ttc)} DH`, tx, y + 4, { width: 224, align: 'right' });
    y += 28;
    (d.apresTotaux || []).forEach(([l, v, gras]) => {
      doc.font(gras ? 'Helvetica-Bold' : 'Helvetica').fontSize(10).fillColor('#222').text(txt(l), tx, y).text(`${nb(v)} DH`, tx, y, { width: 230, align: 'right' });
      y += 16;
    });
    y += 8;

    if (d.enLettres) {
      sautSiBesoin(40);
      doc.font('Helvetica').fontSize(9.5).fillColor('#222')
        .text(`Arrêtée la présente ${d.titre.toLowerCase()} à la somme de : `, 40, y, { width: W, continued: true })
        .font('Helvetica-Bold').text(`${montantEnLettres(d.total_ttc)} TTC.`);
      y = doc.y + 14;
    }
    if (d.notes) {
      sautSiBesoin(40);
      doc.font('Helvetica-Oblique').fontSize(8.5).fillColor('#555').text(txt(d.notes), 40, y, { width: W });
      y = doc.y + 14;
    }
    if (d.rib) {
      sautSiBesoin(30);
      doc.font('Helvetica').fontSize(9).fillColor('#222').text(`Règlement par virement — RIB : ${txt(d.rib)}`, 40, y, { width: W });
      y = doc.y + 14;
    }
    if (d.signature) {
      sautSiBesoin(70);
      doc.font('Helvetica').fontSize(9).fillColor('#222').text('Bon pour accord — date et signature du client :', 40, y);
      doc.text('Pour le cabinet :', 40 + W / 2 + 20, y);
    }

    // Pied de page
    const range = doc.bufferedPageRange();
    const mentions = mentionsCabinet(cabinet);
    for (let i = range.start; i < range.start + range.count; i++) {
      doc.switchToPage(i);
      doc.page.margins.bottom = 0;
      doc.font('Helvetica').fontSize(7.5).fillColor('#999')
        .text(txt(`${cabinet.nom}${mentions ? ` — ${mentions}` : ''} — ${d.titre === 'DEVIS' ? 'Devis' : 'Facture'} ${d.numero} — page ${i + 1}/${range.count}`),
          40, doc.page.height - 30, { width: W, align: 'center', lineBreak: false });
    }
    doc.end();
  });
}

const blocClient = (nom, adresse, ville, tel, ice) => ({ nom, lignes: [adresse, ville, tel, ice && `ICE / CIN ${ice}`] });
const blocProjet = (d) => ({ nom: d.projet_nom, lignes: [`${TYPES[d.type_construction] || ''} — ${d.projet_ville}`, d.projet_adresse] });

export function genererPdfDevis(devis, cabinet) {
  return genererPdf({
    titre: 'DEVIS', numero: devis.numero,
    infos: [`Date : ${date(devis.date_devis)}`, `Validité : ${devis.validite_jours} jours`],
    client: blocClient(devis.client_nom, devis.client_adresse, devis.client_ville, devis.client_telephone, devis.client_cin_ice),
    projet: blocProjet(devis),
    lignes: devis.lignes, taux_tva: devis.taux_tva, total_ht: devis.total_ht, total_tva: devis.total_tva, total_ttc: devis.total_ttc,
    notes: devis.notes, signature: true,
  }, cabinet);
}

export function genererPdfFacture(f, cabinet) {
  const apres = [];
  if (f.total_paye > 0) {
    apres.push(['Déjà réglé', f.total_paye]);
    apres.push(['Reste à payer', f.reste, true]);
  }
  const notes = [
    f.type === 'acompte' ? `Facture d’acompte de ${nb(f.pourcentage, f.pourcentage % 1 ? 2 : 0)} % sur le devis ${f.devis_numero}.` : `Facture relative au devis ${f.devis_numero}.`,
    f.statut === 'annulee' ? 'FACTURE ANNULÉE.' : null,
    f.paiements.length ? `Règlements reçus : ${f.paiements.map((p) => `${date(p.date_paiement)} ${MODES[p.mode]} ${nb(p.montant)} DH`).join(' ; ')}.` : null,
    f.notes,
  ].filter(Boolean).join('\n');
  return genererPdf({
    titre: 'FACTURE', numero: f.numero,
    infos: [`Date : ${date(f.date_facture)}`, `Échéance : ${date(f.date_echeance)}`, `Devis : ${f.devis_numero}`],
    client: blocClient(f.client_nom, f.client_adresse, null, null, f.client_ice),
    projet: blocProjet(f),
    lignes: f.lignes, taux_tva: f.taux_tva, total_ht: f.total_ht, total_tva: f.total_tva, total_ttc: f.total_ttc,
    apresTotaux: apres, enLettres: true, notes, rib: cabinet.rib,
  }, cabinet);
}
