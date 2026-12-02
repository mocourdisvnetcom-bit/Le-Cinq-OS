// Montant en toutes lettres (usage marocain sur les factures : « Arrêtée la présente facture à la somme de … »).
const UNITES = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix',
  'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize', 'dix-sept', 'dix-huit', 'dix-neuf'];
const DIZAINES = ['', '', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante', 'soixante', 'quatre-vingt', 'quatre-vingt'];

function moinsDeCent(n) {
  if (n < 20) return UNITES[n];
  const d = Math.floor(n / 10); let u = n % 10;
  if (d === 7 || d === 9) u += 10; // soixante-dix, quatre-vingt-dix
  let mot = DIZAINES[d];
  if (u === 0) return d === 8 ? 'quatre-vingts' : mot;
  if ((u === 1 || u === 11) && d < 8) mot += ' et';
  return `${mot}${mot.endsWith(' et') ? ' ' : '-'}${UNITES[u]}`;
}

function moinsDeMille(n, final) {
  const c = Math.floor(n / 100); const r = n % 100;
  let mot = '';
  if (c > 1) mot = `${UNITES[c]} cent${r === 0 && final ? 's' : ''}`;
  else if (c === 1) mot = 'cent';
  if (r) mot += `${mot ? ' ' : ''}${moinsDeCent(r)}`;
  if (!final && mot.endsWith('quatre-vingts')) mot = mot.slice(0, -1);
  return mot;
}

export function entierEnLettres(n) {
  n = Math.floor(Math.abs(n));
  if (n === 0) return 'zéro';
  const tranches = [[1e9, 'milliard'], [1e6, 'million'], [1e3, 'mille']];
  const parts = [];
  for (const [val, nom] of tranches) {
    const q = Math.floor(n / val);
    if (!q) continue;
    n %= val;
    if (nom === 'mille') parts.push(q === 1 ? 'mille' : `${moinsDeMille(q, false)} mille`);
    else parts.push(`${moinsDeMille(q, true)} ${nom}${q > 1 ? 's' : ''}`);
  }
  if (n) parts.push(moinsDeMille(n, true));
  return parts.join(' ');
}

/** 1234.5 → « mille deux cent trente-quatre dirhams et cinquante centimes » */
export function montantEnLettres(montant) {
  const total = Math.round(Math.abs(montant) * 100);
  const dh = Math.floor(total / 100); const cts = total % 100;
  const de = dh > 0 && dh % 1e6 === 0 ? 'de ' : ''; // « un million de dirhams »
  let s = `${entierEnLettres(dh)} ${de}dirham${dh > 1 ? 's' : ''}`;
  if (cts) s += ` et ${entierEnLettres(cts)} centime${cts > 1 ? 's' : ''}`;
  return s;
}
