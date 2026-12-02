import fs from 'node:fs';
import PDFDocument from 'pdfkit';
import { cheminStocke } from './fichiers.js';

// Formatage sans espaces insécables fines (non couvertes par les polices PDF standard)
const nb = (n, d = 2) => {
  const [e, f] = Math.abs(Number(n || 0)).toFixed(d).split('.');
  return `${n < 0 ? '-' : ''}${e.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}${d ? `,${f}` : ''}`;
};
const qte = (n) => (Number.isInteger(Number(n)) ? nb(n, 0) : nb(n, 2));
// Les polices PDF standard (WinAnsi) ne couvrent pas tous les caractères : on remplace les autres.
const REMPLACE = { '≈': '~', '≤': '<=', '≥': '>=', '\u202f': ' ', '\u00a0': ' ', '→': '->', '⌀': 'Ø' };
const txt = (s) => String(s ?? '').replace(/[^\x09\x0a\x0d\x20-\x7e\xa0-\xff€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]/g, (c) => REMPLACE[c] ?? '?');
const date = (s) => new Date(s).toLocaleDateString('fr-FR');
const TYPES = { villa: 'Villa', immeuble: 'Immeuble', local_commercial: 'Local commercial' };
const ACCENT = '#b5562d';

export function genererPdfDevis(devis, cabinet) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40, bufferPages: true, info: { Title: `Devis ${devis.numero}`, Author: cabinet.nom } });
    const morceaux = [];
    doc.on('data', (c) => morceaux.push(c));
    doc.on('end', () => resolve(Buffer.concat(morceaux)));
    doc.on('error', reject);

    const W = doc.page.width - 80;
    // En-tête : logo + cabinet
    let x = 40;
    if (cabinet.logo && !cabinet.logo.endsWith('.webp')) {
      try {
        const p = cheminStocke('logos', cabinet.logo);
        if (fs.existsSync(p)) { doc.image(p, 40, 40, { fit: [110, 60] }); x = 165; }
      } catch { /* logo illisible : ignoré */ }
    }
    doc.fillColor('#000').font('Helvetica-Bold').fontSize(14).text(txt(cabinet.nom), x, 42);
    doc.font('Helvetica').fontSize(9).fillColor('#444');
    [cabinet.adresse, [cabinet.ville].filter(Boolean).join(''), cabinet.telephone && `Tél. ${cabinet.telephone}`, cabinet.email, cabinet.ice && `ICE ${cabinet.ice}`]
      .filter(Boolean).forEach((l) => doc.text(txt(l), x));

    doc.font('Helvetica-Bold').fontSize(20).fillColor(ACCENT).text('DEVIS', 40, 42, { width: W, align: 'right' });
    doc.font('Helvetica').fontSize(9).fillColor('#444')
      .text(`N° ${devis.numero}`, { width: W, align: 'right' })
      .text(`Date : ${date(devis.date_devis)}`, { width: W, align: 'right' })
      .text(`Validité : ${devis.validite_jours} jours`, { width: W, align: 'right' });

    // Client et projet
    let y = 135;
    doc.roundedRect(40, y, W / 2 - 8, 78, 4).fillAndStroke('#f6f5f1', '#dedad0');
    doc.roundedRect(40 + W / 2 + 8, y, W / 2 - 8, 78, 4).fillAndStroke('#f6f5f1', '#dedad0');
    doc.fillColor('#888').fontSize(8).text('CLIENT', 50, y + 8).text('PROJET', 50 + W / 2 + 8, y + 8);
    doc.fillColor('#000').font('Helvetica-Bold').fontSize(10).text(txt(devis.client_nom), 50, y + 20, { width: W / 2 - 28 });
    doc.font('Helvetica').fontSize(9).fillColor('#333');
    [devis.client_adresse, devis.client_ville, devis.client_telephone, devis.client_cin_ice && `CIN/ICE ${devis.client_cin_ice}`].filter(Boolean)
      .slice(0, 3).forEach((l) => doc.text(txt(l), { width: W / 2 - 28 }));
    doc.font('Helvetica-Bold').fontSize(10).fillColor('#000').text(txt(devis.projet_nom), 58 + W / 2, y + 20, { width: W / 2 - 28 });
    doc.font('Helvetica').fontSize(9).fillColor('#333')
      .text(`${TYPES[devis.type_construction] || ''} — ${devis.projet_ville}`, { width: W / 2 - 28 });
    if (devis.projet_adresse) doc.text(txt(devis.projet_adresse), { width: W / 2 - 28 });

    // Tableau
    y = 230;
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
    devis.lignes.forEach((l) => {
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
    sautSiBesoin(80);
    y += 10;
    const tx = 40 + W - 230;
    [['Total HT', devis.total_ht], [`TVA ${nb(devis.taux_tva, devis.taux_tva % 1 ? 2 : 0)} %`, devis.total_tva]].forEach(([l, v]) => {
      doc.font('Helvetica').fontSize(10).fillColor('#222').text(l, tx, y).text(`${nb(v)} DH`, tx, y, { width: 230, align: 'right' });
      y += 16;
    });
    doc.rect(tx - 6, y - 2, 236, 22).fill(ACCENT);
    doc.font('Helvetica-Bold').fontSize(11).fillColor('#fff').text('Total TTC', tx, y + 4).text(`${nb(devis.total_ttc)} DH`, tx, y + 4, { width: 224, align: 'right' });
    y += 34;

    if (devis.notes) {
      sautSiBesoin(40);
      doc.font('Helvetica-Oblique').fontSize(8.5).fillColor('#555').text(txt(devis.notes), 40, y, { width: W });
      y = doc.y + 20;
    }
    sautSiBesoin(70);
    doc.font('Helvetica').fontSize(9).fillColor('#222').text('Bon pour accord — date et signature du client :', 40, y);
    doc.text('Pour le cabinet :', 40 + W / 2 + 20, y);

    // Pied de page
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i++) {
      doc.switchToPage(i);
      doc.page.margins.bottom = 0;
      doc.font('Helvetica').fontSize(7.5).fillColor('#999')
        .text(`${cabinet.nom} — Devis ${devis.numero} — page ${i + 1}/${range.count}`, 40, doc.page.height - 30, { width: W, align: 'center', lineBreak: false });
    }
    doc.end();
  });
}
