# devis-architecte

Application web pour les cabinets d’architecture au Maroc : **devis et métrés automatiques à partir de plans**.

- **Frontend** : React 19 + Vite (`frontend/`)
- **Backend** : Node.js + Express 5 (`backend/`)
- **Base de données** : SQLite (better-sqlite3), fichier `backend/data/devis.sqlite`
- **IA** : API Claude (Anthropic) pour lire les plans

## Démarrage rapide

Prérequis : **Node.js 20 ou plus récent** (https://nodejs.org).

```bash
cd devis-architecte
npm start
```

`npm start` (ou `node demarrer.mjs`) fait tout : installe les dépendances la première fois, crée `backend/.env` avec un secret aléatoire, prépare un **compte de démonstration** rempli, puis lance l’API (port 4000) et l’interface sur **http://localhost:5173**.

| Compte de démonstration | |
|---|---|
| Email | `demo@devisarchi.ma` |
| Mot de passe | `demo1234` |

Il contient 3 clients et projets (villa, immeuble, boutique) avec leurs plans analysés, des devis, des factures, des paiements, une facture en retard et un devis à relancer. `npm run demo -- --reset` le remet à zéro.

L’analyse de **vos propres plans** par l’IA nécessite une clé API Claude : renseignez `ANTHROPIC_API_KEY` dans `backend/.env`, puis relancez. Tout le reste fonctionne sans clé.

Lancement manuel : `npm install && npm run install:all`, copier `backend/.env.example` en `backend/.env` (éditer `JWT_SECRET`), puis `npm run dev`.
La base SQLite est créée automatiquement au premier lancement, avec la bibliothèque de matériaux par défaut.

## Configuration (`backend/.env`)

| Variable | Rôle |
|---|---|
| `PORT` | Port de l’API (4000) |
| `JWT_SECRET` | Secret de signature des jetons — chaîne aléatoire longue, obligatoire |
| `JWT_EXPIRES_IN` | Durée de session (`7d`) |
| `DB_PATH` | Fichier SQLite |
| `UPLOAD_DIR` | Dossier de stockage des logos et des plans (non servi publiquement) |
| `MAX_UPLOAD_MB` | Taille maximale d’un plan (20 Mo) |
| `CORS_ORIGIN` | Origine autorisée du frontend |
| `ANTHROPIC_API_KEY` | Clé API Claude, nécessaire pour l’analyse des plans |
| `CLAUDE_MODEL` | Modèle utilisé (`claude-opus-5-5` par défaut) |

## Fonctionnalités

1. **Structure** — monorepo `backend/` + `frontend/`, proxy Vite `/api` → Express.
2. **Base de données** — tables `users`, `cabinets`, `clients`, `projets`, `plans`, `materiaux`, `devis`, `lignes_devis`, `abonnements` (`backend/src/db/schema.sql`). 28 matériaux par défaut (gros œuvre, maçonnerie, étanchéité, revêtements, menuiserie, lots techniques) avec prix HT en DH pour 10 villes (`backend/src/db/materiauxDefaut.js`). **Les prix sont indicatifs** : chaque cabinet devra les ajuster à ses fournisseurs.
3. **Connexion** — inscription (crée le cabinet + un abonnement d’essai de 14 jours), connexion email + mot de passe (bcrypt), jeton JWT, limitation des tentatives. Page « Mon cabinet » : nom, adresse, ville, téléphone, email, ICE, logo (PNG/JPG/WebP, 2 Mo).
4. **Clients et projets** — ajout, modification, suppression, recherche. Un projet a un client, une ville et un type (villa, immeuble, local commercial). Filtres par type et par ville ; création d’un client directement depuis le formulaire de projet.
5. **Import de plans** — PDF, JPG, PNG par glisser-déposer ou sélection, aperçu intégré (image ou PDF).
6. **Analyse par IA** — Claude lit le plan et renvoie un JSON (surfaces des pièces, longueurs de murs extérieurs/intérieurs, nombre de portes et de fenêtres, échelle, hauteur sous plafond, remarques, niveau de confiance). Le résultat s’affiche dans des tableaux modifiables ; les corrections sont enregistrées.

7. **Calcul des quantités** — à partir du métré (corrigé ou non), calcul par lot : béton armé, acier, hourdis, poutrelles, agglos, briques, mortier, enduits, étanchéité, carrelage, faïence, plinthes, faux plafond, peinture, menuiseries, points électriques, plomberie. Paramètre « niveaux identiques » (la toiture n’est comptée qu’une fois). Chaque ligne indique son mode de calcul (`backend/src/services/metre.js`).
8. **Devis** — création en un clic depuis le plan, avec les prix de la ville du projet. Numérotation `D-AAAA-0001` par cabinet. Lignes, quantités, prix, TVA (20 % par défaut), validité, statut (brouillon, envoyé, accepté, refusé) et notes modifiables.
9. **Export PDF** — devis A4 avec logo, coordonnées du cabinet et du client, sous-totaux par lot, totaux HT/TVA/TTC, zone de signature.
10. **Matériaux** — bibliothèque de prix par ville ; chaque cabinet peut remplacer un prix par le sien (et revenir au prix par défaut).

11. **Abonnements** — formules Essai (14 jours, 10 analyses), Solo (290 DH HT/mois, 30 analyses), Cabinet (690 DH, 100 analyses), Entreprise (1 490 DH, illimité). Seules les analyses réussies sont décomptées. Quota atteint ou abonnement expiré : l’analyse et la création de devis sont bloquées (consultation toujours possible), avec un bandeau d’alerte. Le paiement en ligne n’est pas branché : le changement de formule est immédiat, la facturation se fait à part. Prix des formules indicatifs (`backend/src/services/abonnements.js`).

12. **Équipe** — l’administrateur invite des collaborateurs par un lien à usage unique (valable 7 jours, partageable par WhatsApp ou email ; seule son empreinte est stockée). Rôles : *membre* (clients, projets, plans, analyses, devis) et *administrateur* (en plus : profil du cabinet, prix des matériaux, abonnement, équipe). Places par formule : Essai 3, Solo 1, Cabinet 10, Entreprise illimité. Un membre retiré perd l’accès immédiatement ; le cabinet garde toujours au moins un administrateur. Changement de mot de passe dans « Mon cabinet ».
13. **Suivi des devis jusqu’à la facture** — un devis envoyé depuis plus de 7 jours est signalé « à relancer » (filtre dans la liste) ; le bouton *Relancer le client* enregistre la relance et prépare un message WhatsApp / email. Un devis accepté devient une facture **totale** ou des factures d’**acompte** en pourcentage (puis le solde) ; dès la première facture, ses lignes et sa TVA sont verrouillées et il ne peut plus être supprimé. Factures numérotées F-AAAA-NNNN, client figé à l’émission, paiements enregistrés (virement, chèque, espèces, effet, carte), statut *à payer / payée / en retard / annulée* et tableau de bord *facturé / encaissé / reste à encaisser*. PDF de facture avec les mentions marocaines (ICE, IF, RC, patente, RIB) et le montant en toutes lettres.
14. **Tableau de bord d’accueil** — page d’arrivée après connexion : encaissé du mois (comparé au mois précédent), reste à encaisser et montant en retard, devis en attente de réponse, taux d’acceptation sur 12 mois, graphique des encaissements sur 12 mois (survol pour le détail, vue tableau), liste « À faire » (factures en retard, devis à relancer), projets en cours, quota d’analyses restant. Un compte neuf voit un guide « Pour démarrer ». Menu adapté au téléphone.

> Les ratios de calcul et les prix sont des **estimations indicatives** : à valider par l’architecte avant envoi au client.

### Sécurité des fichiers

- Type vérifié deux fois : type MIME déclaré **et** signature binaire du contenu (un faux PDF est rejeté et effacé).
- Nom de stockage aléatoire (UUID), jamais exposé ; aucun accès statique au dossier `uploads/`.
- Téléchargement uniquement via l’API, avec jeton, et seulement pour les fichiers du cabinet de l’utilisateur (`X-Content-Type-Options: nosniff`).
- Empreinte SHA-256 enregistrée ; fichiers supprimés du disque avec le plan ou le projet.

### Analyse IA (détails)

- Appel via le SDK officiel `@anthropic-ai/sdk`, modèle `claude-opus-5-5`, effort `high`.
- **Sorties structurées** (`output_config.format` avec schéma JSON, voir `backend/src/services/analysePlan.js`) : la réponse respecte toujours le schéma, puis elle est normalisée côté serveur (valeurs négatives ou invalides ramenées à 0, totaux recalculés).
- **Repli automatique** activé (`fallbacks: "default"`) : si le modèle décline une requête, l’API la relance sur un modèle de repli.
- Les images de plus de 3,5 Mo ou 4000 px sont réduites (sharp) pour respecter la limite de l’API ; les PDF sont envoyés tels quels.
- Une seule analyse à la fois par plan ; les erreurs (clé absente, refus, réponse tronquée) sont affichées à l’utilisateur.
- Coût indicatif : quelques centimes de dollar par plan (prix Claude Opus 5.5 : 4 $ / 20 $ par million de jetons en entrée / sortie).

## API

| Méthode | Route | Description |
|---|---|---|
| POST | `/api/auth/register` | Inscription (`email`, `password`, `nom`, `cabinet_nom`) |
| POST | `/api/auth/login` | Connexion → `{ token, user }` |
| GET | `/api/auth/me` | Utilisateur courant |
| PUT | `/api/auth/mot-de-passe` | Changement de mot de passe (`actuel`, `nouveau`) |
| GET | `/api/equipe` | Membres, invitations en attente, places |
| POST/DELETE | `/api/equipe/invitations[/:id]` | Inviter (`email`, `nom`, `role`) / annuler — admin |
| PUT/DELETE | `/api/equipe/:id` | Changer le rôle / retirer un membre — admin |
| GET/POST | `/api/invitations/:token[/accepter]` | Page d’invitation publique / activation du compte |
| POST | `/api/devis/:id/relance` | Enregistre une relance et renvoie le message à envoyer |
| POST | `/api/devis/:id/factures` | Facturer un devis accepté (`type` totale/acompte, `pourcentage`, `echeance_jours`) |
| GET | `/api/factures` | Liste (`statut` emise/payee/annulee/retard, `q`, `devis_id`) + résumé |
| GET | `/api/factures/:id[/pdf]` | Détail (lignes, paiements, reste) / PDF |
| POST/DELETE | `/api/factures/:id/paiements[/:pid]` | Enregistrer / supprimer un paiement |
| POST | `/api/factures/:id/annuler` | Annuler une facture (elle reste numérotée) |
| GET | `/api/tableau-de-bord` | Indicateurs, encaissements des 12 derniers mois, retards, relances, projets récents |
| GET/PUT | `/api/cabinet` | Profil du cabinet |
| POST/GET/DELETE | `/api/cabinet/logo` | Logo (multipart, champ `logo`) |
| GET/POST | `/api/clients` | Liste (`?q=`) / création |
| GET/PUT/DELETE | `/api/clients/:id` | Détail / modification / suppression |
| GET/POST | `/api/projets` | Liste (`?q=&type=&ville=&client_id=`) / création |
| GET/PUT/DELETE | `/api/projets/:id` | Détail / modification / suppression |
| GET/POST | `/api/projets/:id/plans` | Plans du projet / import (multipart, champ `plan`) |
| GET/DELETE | `/api/plans/:id` | Métadonnées + analyse / suppression |
| GET | `/api/plans/:id/fichier` | Fichier du plan (aperçu) |
| POST | `/api/plans/:id/analyse` | Lance l’analyse IA |
| PUT | `/api/plans/:id/analyse` | Enregistre les corrections |
| GET | `/api/plans/:id/quantites?niveaux=` | Quantités chiffrées |
| GET/POST | `/api/devis` | Liste (`?projet_id=`) / création (`plan_id`, `niveaux`) |
| GET/PUT/DELETE | `/api/devis/:id` | Détail / modification (lignes, TVA, statut…) / suppression |
| GET | `/api/devis/:id/pdf` | Devis en PDF |
| GET | `/api/materiaux?ville=` | Prix applicables pour une ville |
| GET/POST | `/api/abonnement` | Situation (formule, quota) / changement de formule (`formule`) |
| PUT | `/api/materiaux/:code` | Prix personnalisé (`ville`, `prix` ; `prix: null` = défaut) |

Toutes les routes sauf `auth/register`, `auth/login` et `invitations/*` exigent `Authorization: Bearer <token>`.

## Tests

```bash
npm test   # tests du backend (node:test) : base, auth, clients/projets, plans, analyse IA (client Claude simulé), quantités, devis et PDF
```

## Structure

```
devis-architecte/
├── backend/
│   ├── src/
│   │   ├── app.js, server.js, config.js
│   │   ├── db/            schema.sql, index.js, materiauxDefaut.js, seed.js
│   │   ├── middleware/    auth.js (JWT), rateLimit.js
│   │   ├── routes/        auth, cabinet, clients, projets, plans, devis, materiaux
│   │   └── services/      fichiers.js, analysePlan.js (Claude), metre.js, prix.js, pdfDevis.js
│   ├── test/
│   ├── uploads/           logos/, plans/  (ignorés par git)
│   └── .env.example
└── frontend/
    └── src/
        ├── api.js, auth.jsx, hooks.js, constants.js
        ├── components/    Layout, PlansProjet, AnalysePlan, QuantitesDevis, ui
        └── pages/         Auth, Cabinet, Clients, Projets, ProjetDetail, Devis, Materiaux
```
