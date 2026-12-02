// Bibliothèque de matériaux par défaut — prix HT indicatifs en DH (marché marocain, base Marrakech).
// Les prix par ville sont obtenus avec un coefficient régional. Ce sont des valeurs de départ :
// chaque cabinet peut les ajuster à ses fournisseurs.

export const VILLES = {
  Casablanca: 1.06,
  Rabat: 1.05,
  Tanger: 1.04,
  Marrakech: 1.0,
  Agadir: 1.03,
  'Fès': 0.97,
  'Meknès': 0.97,
  Oujda: 0.99,
  'Kénitra': 1.01,
  'Tétouan': 1.03,
};

export const MATERIAUX_BASE = [
  // Gros œuvre
  { code: 'GO-CIM', categorie: 'Gros œuvre', nom: 'Ciment CPJ 45 (sac 50 kg)', unite: 'sac', prix: 78 },
  { code: 'GO-SAB', categorie: 'Gros œuvre', nom: 'Sable de construction', unite: 'm³', prix: 190 },
  { code: 'GO-GRA', categorie: 'Gros œuvre', nom: 'Gravette 15/25', unite: 'm³', prix: 210 },
  { code: 'GO-ACI', categorie: 'Gros œuvre', nom: 'Acier haute adhérence (fer à béton)', unite: 'kg', prix: 11.5 },
  { code: 'GO-BPE', categorie: 'Gros œuvre', nom: 'Béton prêt à l’emploi B25', unite: 'm³', prix: 950 },
  { code: 'GO-HOU', categorie: 'Gros œuvre', nom: 'Hourdis 16 cm', unite: 'u', prix: 6.5 },
  { code: 'GO-POU', categorie: 'Gros œuvre', nom: 'Poutrelle précontrainte', unite: 'ml', prix: 38 },
  // Maçonnerie
  { code: 'MA-B08', categorie: 'Maçonnerie', nom: 'Brique creuse 8 trous', unite: 'u', prix: 2.6 },
  { code: 'MA-B12', categorie: 'Maçonnerie', nom: 'Brique creuse 12 trous', unite: 'u', prix: 3.4 },
  { code: 'MA-AGG', categorie: 'Maçonnerie', nom: 'Agglo (parpaing) 20 cm', unite: 'u', prix: 6.5 },
  { code: 'MA-ENE', categorie: 'Maçonnerie', nom: 'Enduit ciment extérieur (fourniture et pose)', unite: 'm²', prix: 65 },
  { code: 'MA-ENI', categorie: 'Maçonnerie', nom: 'Enduit ciment intérieur (fourniture et pose)', unite: 'm²', prix: 45 },
  // Étanchéité
  { code: 'ET-TOI', categorie: 'Étanchéité', nom: 'Étanchéité multicouche toiture terrasse', unite: 'm²', prix: 140 },
  // Revêtements
  { code: 'RV-CAR', categorie: 'Revêtements', nom: 'Carrelage grès cérame 60×60 (fourniture)', unite: 'm²', prix: 130 },
  { code: 'RV-POS', categorie: 'Revêtements', nom: 'Pose carrelage', unite: 'm²', prix: 60 },
  { code: 'RV-MAR', categorie: 'Revêtements', nom: 'Marbre local (fourniture et pose)', unite: 'm²', prix: 380 },
  { code: 'RV-FAI', categorie: 'Revêtements', nom: 'Faïence murale (fourniture et pose)', unite: 'm²', prix: 170 },
  { code: 'RV-PLI', categorie: 'Revêtements', nom: 'Plinthes', unite: 'ml', prix: 35 },
  // Plâtrerie / peinture
  { code: 'PL-FPL', categorie: 'Plâtrerie', nom: 'Faux plafond en plâtre (fourniture et pose)', unite: 'm²', prix: 160 },
  { code: 'PE-INT', categorie: 'Peinture', nom: 'Peinture intérieure vinylique 2 couches', unite: 'm²', prix: 38 },
  { code: 'PE-EXT', categorie: 'Peinture', nom: 'Peinture façade', unite: 'm²', prix: 55 },
  // Menuiseries
  { code: 'ME-PIN', categorie: 'Menuiserie', nom: 'Porte intérieure bois (fourniture et pose)', unite: 'u', prix: 2200 },
  { code: 'ME-PEN', categorie: 'Menuiserie', nom: 'Porte d’entrée blindée', unite: 'u', prix: 7500 },
  { code: 'ME-FEN', categorie: 'Menuiserie', nom: 'Fenêtre aluminium double vitrage (1,2 m² environ)', unite: 'u', prix: 2800 },
  { code: 'ME-FER', categorie: 'Menuiserie', nom: 'Ferronnerie (garde-corps, grilles)', unite: 'kg', prix: 45 },
  // Lots techniques
  { code: 'EL-PTS', categorie: 'Électricité', nom: 'Point électrique (fourniture et pose)', unite: 'u', prix: 280 },
  { code: 'PB-PTS', categorie: 'Plomberie', nom: 'Point d’eau (fourniture et pose)', unite: 'u', prix: 650 },
  { code: 'PB-SAN', categorie: 'Plomberie', nom: 'Appareil sanitaire posé (WC, lavabo, douche)', unite: 'u', prix: 1800 },
];

const arrondi = (n) => Math.round(n * 100) / 100;

export function materiauxParVille() {
  const lignes = [];
  for (const [ville, coef] of Object.entries(VILLES)) {
    for (const m of MATERIAUX_BASE) lignes.push({ ...m, ville, prix: arrondi(m.prix * coef) });
  }
  return lignes;
}
