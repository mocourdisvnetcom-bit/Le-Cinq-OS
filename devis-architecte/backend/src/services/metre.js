// Calcul des quantités (métré) à partir de l'analyse d'un plan.
// Ratios indicatifs de la pratique courante au Maroc ; chaque ligne reste modifiable dans le devis.

const r2 = (n) => Math.round(n * 100) / 100;
const PORTE_M2 = 0.9 * 2.1;
const FENETRE_M2 = 1.2 * 1.25;
const PORTE_ENTREE_M2 = 1.2 * 2.2;

// Béton armé (fondations + poteaux + poutres + dalle) par m² de plancher, selon le type
const RATIO_BETON = { villa: 0.3, immeuble: 0.35, local_commercial: 0.3 };
const ACIER_KG_PAR_M3 = 100;

const PIECE_HUMIDE = /(sdb|salle\s*d.?eau|salle\s*de\s*bain|bain|douche|wc|toilette)/i;
const CUISINE = /cuisine/i;
const PIECE_FAUX_PLAFOND = /(s[ée]jour|salon|hall|entr[ée]e|d[ée]gagement|couloir|living|r[ée]ception)/i;
const EXTERIEUR = /(terrasse|balcon|jardin|cour|patio|parking|garage)/i;

/**
 * @param analyse  analyse normalisée (pieces, murs, portes, fenetres, hauteur_sous_plafond_m)
 * @param options  { type_construction, niveaux }
 * @returns { hypotheses, lignes: [{ lot, code, quantite, detail }] }
 */
export function calculerQuantites(analyse, { type_construction = 'villa', niveaux = 1 } = {}) {
  const n = Math.max(1, Math.min(50, Math.round(Number(niveaux) || 1)));
  const h = analyse.hauteur_sous_plafond_m || (type_construction === 'immeuble' ? 2.9 : 3);
  const pieces = analyse.pieces || [];
  const interieures = pieces.filter((p) => !EXTERIEUR.test(p.nom));
  const S = interieures.reduce((s, p) => s + (p.surface_m2 || 0), 0);
  const sExt = pieces.filter((p) => EXTERIEUR.test(p.nom)).reduce((s, p) => s + (p.surface_m2 || 0), 0);
  const sPlancher = S * 1.15 + sExt; // surface construite ≈ habitable + emprise des murs
  const lExt = (analyse.murs || []).filter((m) => m.type === 'exterieur').reduce((s, m) => s + m.longueur_m, 0);
  const lInt = (analyse.murs || []).filter((m) => m.type === 'interieur').reduce((s, m) => s + m.longueur_m, 0);
  const portes = analyse.portes || 0;
  const fenetres = analyse.fenetres || 0;
  const portesInt = Math.max(0, portes - 1);

  const murExtNet = Math.max(0, lExt * h - fenetres * FENETRE_M2 - (portes > 0 ? PORTE_ENTREE_M2 : 0));
  const cloisonNet = Math.max(0, lInt * h - portesInt * PORTE_M2);
  const perimetre = (p) => (p.longueur_m && p.largeur_m ? 2 * (p.longueur_m + p.largeur_m) : 4 * Math.sqrt(p.surface_m2 || 0));
  const humides = interieures.filter((p) => PIECE_HUMIDE.test(p.nom));
  const cuisines = interieures.filter((p) => CUISINE.test(p.nom));
  const sFauxPlafond = interieures.filter((p) => PIECE_FAUX_PLAFOND.test(p.nom)).reduce((s, p) => s + (p.surface_m2 || 0), 0);
  const faience = humides.reduce((s, p) => s + perimetre(p) * 2.0, 0) + cuisines.reduce((s, p) => s + perimetre(p) * 0.6, 0);
  const plinthes = interieures.filter((p) => !PIECE_HUMIDE.test(p.nom)).reduce((s, p) => s + perimetre(p), 0);
  const beton = sPlancher * (RATIO_BETON[type_construction] ?? 0.3);
  const enduitInt = murExtNet + 2 * cloisonNet;

  const L = [];
  const add = (lot, code, q, detail) => { if (q > 0) L.push({ lot, code, quantite: q * n, detail }); };

  add('Gros œuvre', 'GO-BPE', beton, `${r2(sPlancher)} m² plancher × ${RATIO_BETON[type_construction] ?? 0.3} m³/m²`);
  add('Gros œuvre', 'GO-ACI', beton * ACIER_KG_PAR_M3, `${ACIER_KG_PAR_M3} kg d’acier par m³ de béton`);
  add('Gros œuvre', 'GO-HOU', sPlancher * 8, 'Plancher hourdis : 8 u/m²');
  add('Gros œuvre', 'GO-POU', sPlancher * 1.7, 'Plancher hourdis : 1,7 ml/m²');
  add('Maçonnerie', 'MA-AGG', murExtNet * 12.5, `Murs extérieurs : ${r2(murExtNet)} m² nets × 12,5 u/m²`);
  add('Maçonnerie', 'MA-B08', cloisonNet * 15, `Cloisons : ${r2(cloisonNet)} m² nets × 15 u/m²`);
  add('Maçonnerie', 'GO-CIM', (murExtNet + cloisonNet) * 0.25, 'Mortier de pose : 0,25 sac/m² de mur');
  add('Maçonnerie', 'GO-SAB', (murExtNet + cloisonNet) * 0.03, 'Mortier de pose : 0,03 m³/m² de mur');
  add('Maçonnerie', 'MA-ENE', murExtNet, 'Face extérieure des murs');
  add('Maçonnerie', 'MA-ENI', enduitInt, 'Face intérieure des murs + deux faces des cloisons');
  add('Étanchéité', 'ET-TOI', n === 1 ? sPlancher : sPlancher / n, 'Toiture terrasse (dernier niveau)');
  add('Revêtements', 'RV-CAR', S * 1.05, 'Surface des pièces + 5 % de chutes');
  add('Revêtements', 'RV-POS', S, 'Surface des pièces');
  add('Revêtements', 'RV-FAI', faience, 'Salles d’eau sur 2 m de haut, crédence cuisine');
  add('Revêtements', 'RV-PLI', plinthes, 'Périmètre des pièces sèches');
  add('Plâtrerie', 'PL-FPL', sFauxPlafond, 'Séjour, salon, hall et circulations');
  add('Peinture', 'PE-INT', enduitInt + S, 'Murs intérieurs + plafonds');
  add('Peinture', 'PE-EXT', murExtNet, 'Façades');
  add('Menuiserie', 'ME-PEN', portes > 0 ? 1 : 0, 'Porte d’entrée');
  add('Menuiserie', 'ME-PIN', portesInt, 'Portes intérieures');
  add('Menuiserie', 'ME-FEN', fenetres, 'Fenêtres et portes-fenêtres');
  add('Électricité', 'EL-PTS', Math.ceil(S / 5), '1 point pour 5 m²');
  add('Plomberie', 'PB-PTS', humides.length * 3 + cuisines.length * 2, '3 par salle d’eau, 2 par cuisine');
  add('Plomberie', 'PB-SAN', humides.length * 3, '3 appareils par salle d’eau');

  return {
    hypotheses: {
      niveaux: n, hauteur_m: h, surface_habitable_m2: r2(S * n), surface_plancher_m2: r2(sPlancher * n),
      murs_exterieurs_nets_m2: r2(murExtNet * n), cloisons_nettes_m2: r2(cloisonNet * n),
    },
    lignes: L,
  };
}

/** Arrondi de la quantité selon l'unité (pièces entières, sacs entiers, sinon 2 décimales). */
export function arrondiQuantite(q, unite) {
  return ['u', 'sac'].includes(unite) ? Math.ceil(q - 1e-9) : r2(q);
}
