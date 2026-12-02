import Anthropic from '@anthropic-ai/sdk';
import sharp from 'sharp';
import { config } from '../config.js';
import { HttpError } from '../httpError.js';

// ---------------------------------------------------------------------------
// Schéma JSON imposé à Claude (sorties structurées) : la réponse est garantie
// conforme à ce schéma, puis normalisée par `normaliserAnalyse`.
// ---------------------------------------------------------------------------
const nombreOuNull = { anyOf: [{ type: 'number' }, { type: 'null' }] };

export const SCHEMA_ANALYSE = {
  type: 'object',
  additionalProperties: false,
  required: ['titre', 'echelle', 'hauteur_sous_plafond_m', 'pieces', 'murs', 'portes', 'fenetres', 'confiance', 'remarques'],
  properties: {
    titre: { type: 'string', description: 'Titre ou niveau du plan (ex. « Plan RDC »)' },
    echelle: { type: 'string', description: 'Échelle lue sur le plan, ou « inconnue »' },
    hauteur_sous_plafond_m: { ...nombreOuNull, description: 'Hauteur sous plafond si indiquée' },
    pieces: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['nom', 'niveau', 'surface_m2', 'longueur_m', 'largeur_m'],
        properties: {
          nom: { type: 'string' },
          niveau: { type: 'string', description: 'RDC, R+1, sous-sol… ou « — »' },
          surface_m2: { type: 'number' },
          longueur_m: nombreOuNull,
          largeur_m: nombreOuNull,
        },
      },
    },
    murs: {
      type: 'array',
      description: 'Un élément par façade ou par groupe de cloisons, pas par petit segment',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['designation', 'type', 'longueur_m', 'epaisseur_cm'],
        properties: {
          designation: { type: 'string' },
          type: { type: 'string', enum: ['exterieur', 'interieur'] },
          longueur_m: { type: 'number' },
          epaisseur_cm: nombreOuNull,
        },
      },
    },
    portes: { type: 'integer', description: 'Nombre total de portes (portes-fenêtres exclues)' },
    fenetres: { type: 'integer', description: 'Nombre total de fenêtres, portes-fenêtres et baies' },
    confiance: { type: 'string', enum: ['haute', 'moyenne', 'faible'] },
    remarques: { type: 'array', items: { type: 'string' } },
  },
};

const SYSTEM = `Tu es un métreur-vérificateur expérimenté qui travaille pour des cabinets d'architecture au Maroc.
On te donne un plan architectural (PDF ou image). Tu en extrais les quantités qui serviront à établir un devis.

Méthode :
- Lis d'abord le cartouche, l'échelle et les cotes. Les surfaces écrites sur le plan sont prioritaires ; sinon calcule-les à partir des cotes (longueur × largeur), et à défaut à partir de l'échelle.
- Toutes les mesures sont en mètres (longueurs) et en m² (surfaces), avec au plus deux décimales.
- Pièces : une ligne par pièce, avec son nom tel qu'écrit sur le plan (séjour, chambre, cuisine, SDB, hall, terrasse…). Si le document contient plusieurs niveaux, indique le niveau de chaque pièce.
- Murs : longueur en mètres linéaires mesurée à l'axe. Regroupe par façade pour les murs extérieurs et par grands alignements pour les cloisons intérieures, en évitant de compter deux fois un même mur. Note l'épaisseur si elle est indiquée.
- Portes et fenêtres : compte les symboles (arcs d'ouverture, traits de baie, légende). Les portes-fenêtres et baies vitrées comptent comme fenêtres.
- N'invente rien : si une valeur est illisible ou estimée, mets-le dans « remarques » et baisse la « confiance ». Si le fichier n'est pas un plan, renvoie des listes vides, confiance « faible » et explique-le dans « remarques ».
- Rédige les noms et les remarques en français.`;

// ---------------------------------------------------------------------------
const arrondi = (n) => Math.round(n * 100) / 100;
const nombre = (v) => { if (v === null || v === undefined || v === '') return null; const n = Number(v); return Number.isFinite(n) && n >= 0 ? arrondi(n) : null; };
const texte = (v, max = 120) => String(v ?? '').trim().slice(0, max);
const entier = (v) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= 0 ? n : 0; };

/** Valide et nettoie une analyse (sortie de Claude ou corrections de l'utilisateur). */
export function normaliserAnalyse(a) {
  if (!a || typeof a !== 'object') throw new HttpError(400, 'Analyse invalide');
  const pieces = (Array.isArray(a.pieces) ? a.pieces : [])
    .map((p) => ({ nom: texte(p?.nom) || 'Pièce', niveau: texte(p?.niveau, 40) || '—', surface_m2: nombre(p?.surface_m2) ?? 0, longueur_m: nombre(p?.longueur_m), largeur_m: nombre(p?.largeur_m) }))
    .slice(0, 300);
  const murs = (Array.isArray(a.murs) ? a.murs : [])
    .map((m) => ({ designation: texte(m?.designation) || 'Mur', type: m?.type === 'interieur' ? 'interieur' : 'exterieur', longueur_m: nombre(m?.longueur_m) ?? 0, epaisseur_cm: nombre(m?.epaisseur_cm) }))
    .slice(0, 300);
  const somme = (l, f) => arrondi(l.reduce((s, x) => s + f(x), 0));
  return {
    titre: texte(a.titre, 200),
    echelle: texte(a.echelle, 60) || 'inconnue',
    hauteur_sous_plafond_m: nombre(a.hauteur_sous_plafond_m),
    pieces,
    murs,
    portes: entier(a.portes),
    fenetres: entier(a.fenetres),
    confiance: ['haute', 'moyenne', 'faible'].includes(a.confiance) ? a.confiance : 'faible',
    remarques: (Array.isArray(a.remarques) ? a.remarques : []).map((r) => texte(r, 500)).filter(Boolean).slice(0, 30),
    totaux: {
      surface_m2: somme(pieces, (p) => p.surface_m2),
      murs_exterieurs_ml: somme(murs.filter((m) => m.type === 'exterieur'), (m) => m.longueur_m),
      murs_interieurs_ml: somme(murs.filter((m) => m.type === 'interieur'), (m) => m.longueur_m),
    },
  };
}

// ---------------------------------------------------------------------------
const IMAGE_MAX_OCTETS = 3.5 * 1024 * 1024; // limite API : 5 Mo par image (encodée en base64)
const IMAGE_MAX_PX = 4000;

/** Prépare le bloc de contenu (document PDF ou image) envoyé à Claude. */
export async function blocFichier(buffer, mime) {
  if (mime === 'application/pdf') {
    return { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: buffer.toString('base64') } };
  }
  let data = buffer;
  let media = mime;
  const meta = await sharp(buffer).metadata();
  if (buffer.length > IMAGE_MAX_OCTETS || Math.max(meta.width, meta.height) > IMAGE_MAX_PX) {
    const img = sharp(buffer).rotate().resize({ width: IMAGE_MAX_PX, height: IMAGE_MAX_PX, fit: 'inside', withoutEnlargement: true });
    data = await img.clone().png({ compressionLevel: 9, palette: true }).toBuffer();
    media = 'image/png';
    if (data.length > IMAGE_MAX_OCTETS) { data = await img.jpeg({ quality: 85 }).toBuffer(); media = 'image/jpeg'; }
  }
  return { type: 'image', source: { type: 'base64', media_type: media, data: data.toString('base64') } };
}

let client = null;
/** Pour les tests : remplace le client Anthropic par un double. */
export function setClaudeClient(c) { client = c; }
function getClient() {
  if (client) return client;
  if (!config.anthropicApiKey) throw new HttpError(503, 'Analyse IA non configurée : renseignez ANTHROPIC_API_KEY dans backend/.env');
  client = new Anthropic({ apiKey: config.anthropicApiKey, timeout: 5 * 60 * 1000 });
  return client;
}

const LIBELLES_TYPE = { villa: 'villa', immeuble: 'immeuble', local_commercial: 'local commercial' };

/** Envoie le plan à Claude et renvoie l'analyse normalisée. */
export async function analyserPlan({ buffer, mime, projet }) {
  const c = getClient();
  const bloc = await blocFichier(buffer, mime);
  const consigne = `Projet : ${LIBELLES_TYPE[projet.type_construction] || projet.type_construction} à ${projet.ville}.
Analyse ce plan et renvoie les surfaces des pièces, les longueurs de murs et le nombre de portes et de fenêtres.`;

  let reponse;
  try {
    reponse = await c.beta.messages.create({
      model: config.claudeModel,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default', // si le modèle décline, l'API relance la requête sur un modèle de repli
      system: SYSTEM,
      output_config: { effort: 'high', format: { type: 'json_schema', schema: SCHEMA_ANALYSE } },
      messages: [{ role: 'user', content: [bloc, { type: 'text', text: consigne }] }],
    });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new HttpError(503, 'Clé API Anthropic invalide');
    if (e instanceof Anthropic.RateLimitError) throw new HttpError(429, 'Service d’analyse saturé, réessayez dans une minute');
    if (e instanceof Anthropic.BadRequestError) throw new HttpError(422, `Le fichier n’a pas pu être analysé : ${e.message}`);
    if (e instanceof Anthropic.APIError) throw new HttpError(502, `Erreur du service d’analyse (${e.status ?? 'réseau'})`);
    throw e;
  }

  if (reponse.stop_reason === 'refusal') throw new HttpError(422, 'L’analyse a été refusée par le modèle pour ce fichier');
  if (reponse.stop_reason === 'max_tokens') throw new HttpError(422, 'Plan trop complexe : la réponse a été tronquée');
  const txt = reponse.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  let brut;
  try { brut = JSON.parse(txt); } catch { throw new HttpError(502, 'Réponse de l’IA illisible'); }
  return { ...normaliserAnalyse(brut), source: 'ia', modele: reponse.model, usage: { entree: reponse.usage?.input_tokens, sortie: reponse.usage?.output_tokens } };
}
