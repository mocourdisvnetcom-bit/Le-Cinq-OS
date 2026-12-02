PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS cabinets (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  nom         TEXT NOT NULL,
  logo        TEXT,               -- nom du fichier stocké dans uploads/logos
  adresse     TEXT,
  telephone   TEXT,
  ville       TEXT,
  ice         TEXT,               -- Identifiant Commun de l'Entreprise
  email       TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS users (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  cabinet_id     INTEGER NOT NULL REFERENCES cabinets(id) ON DELETE CASCADE,
  email          TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash  TEXT NOT NULL,
  nom            TEXT,
  role           TEXT NOT NULL DEFAULT 'admin' CHECK (role IN ('admin', 'membre')),
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS clients (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  cabinet_id  INTEGER NOT NULL REFERENCES cabinets(id) ON DELETE CASCADE,
  nom         TEXT NOT NULL,
  email       TEXT,
  telephone   TEXT,
  adresse     TEXT,
  ville       TEXT,
  cin_ice     TEXT,
  notes       TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_clients_cabinet ON clients(cabinet_id);

CREATE TABLE IF NOT EXISTS projets (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  cabinet_id         INTEGER NOT NULL REFERENCES cabinets(id) ON DELETE CASCADE,
  client_id          INTEGER NOT NULL REFERENCES clients(id) ON DELETE RESTRICT,
  nom                TEXT NOT NULL,
  ville              TEXT NOT NULL,
  type_construction  TEXT NOT NULL CHECK (type_construction IN ('villa', 'immeuble', 'local_commercial')),
  adresse            TEXT,
  surface_terrain    REAL,
  description        TEXT,
  statut             TEXT NOT NULL DEFAULT 'en_cours' CHECK (statut IN ('en_cours', 'termine', 'archive')),
  created_at         TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at         TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_projets_cabinet ON projets(cabinet_id);
CREATE INDEX IF NOT EXISTS idx_projets_client ON projets(client_id);

CREATE TABLE IF NOT EXISTS plans (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  projet_id       INTEGER NOT NULL REFERENCES projets(id) ON DELETE CASCADE,
  fichier         TEXT NOT NULL,      -- nom aléatoire sur disque (uploads/plans)
  nom_original    TEXT NOT NULL,
  mime_type       TEXT NOT NULL,
  taille          INTEGER NOT NULL,
  sha256          TEXT NOT NULL,
  analyse_statut  TEXT NOT NULL DEFAULT 'aucune' CHECK (analyse_statut IN ('aucune', 'en_cours', 'terminee', 'erreur')),
  analyse_json    TEXT,               -- résultat (corrigé ou non) de l'analyse IA
  analyse_erreur  TEXT,
  analyse_date    TEXT,
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_plans_projet ON plans(projet_id);

-- cabinet_id NULL = matériau de la bibliothèque par défaut (commune à tous les cabinets)
CREATE TABLE IF NOT EXISTS materiaux (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  cabinet_id  INTEGER REFERENCES cabinets(id) ON DELETE CASCADE,
  code        TEXT NOT NULL,
  categorie   TEXT NOT NULL,
  nom         TEXT NOT NULL,
  unite       TEXT NOT NULL,
  prix        REAL NOT NULL CHECK (prix >= 0),  -- prix unitaire HT en DH
  ville       TEXT NOT NULL,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_materiaux_ville ON materiaux(ville);
CREATE UNIQUE INDEX IF NOT EXISTS uq_materiaux ON materiaux(IFNULL(cabinet_id, 0), code, ville);

CREATE TABLE IF NOT EXISTS devis (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  cabinet_id  INTEGER NOT NULL REFERENCES cabinets(id) ON DELETE CASCADE,
  projet_id   INTEGER NOT NULL REFERENCES projets(id) ON DELETE CASCADE,
  plan_id     INTEGER REFERENCES plans(id) ON DELETE SET NULL,
  numero      TEXT NOT NULL,
  date_devis  TEXT NOT NULL DEFAULT (date('now')),
  validite_jours INTEGER NOT NULL DEFAULT 30,
  statut      TEXT NOT NULL DEFAULT 'brouillon' CHECK (statut IN ('brouillon', 'envoye', 'accepte', 'refuse')),
  taux_tva    REAL NOT NULL DEFAULT 20,
  total_ht    REAL NOT NULL DEFAULT 0,
  total_tva   REAL NOT NULL DEFAULT 0,
  total_ttc   REAL NOT NULL DEFAULT 0,
  notes       TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (cabinet_id, numero)
);

CREATE TABLE IF NOT EXISTS lignes_devis (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  devis_id       INTEGER NOT NULL REFERENCES devis(id) ON DELETE CASCADE,
  materiau_id    INTEGER REFERENCES materiaux(id) ON DELETE SET NULL,
  lot            TEXT,
  designation    TEXT NOT NULL,
  unite          TEXT NOT NULL,
  quantite       REAL NOT NULL DEFAULT 0,
  prix_unitaire  REAL NOT NULL DEFAULT 0,
  total          REAL NOT NULL DEFAULT 0,
  ordre          INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_lignes_devis ON lignes_devis(devis_id);

CREATE TABLE IF NOT EXISTS abonnements (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  cabinet_id    INTEGER NOT NULL REFERENCES cabinets(id) ON DELETE CASCADE,
  formule       TEXT NOT NULL DEFAULT 'essai' CHECK (formule IN ('essai', 'solo', 'cabinet', 'entreprise')),
  statut        TEXT NOT NULL DEFAULT 'actif' CHECK (statut IN ('actif', 'expire', 'annule')),
  prix_mensuel  REAL NOT NULL DEFAULT 0,  -- DH HT
  analyses_max  INTEGER,                  -- NULL = illimité
  date_debut    TEXT NOT NULL DEFAULT (date('now')),
  date_fin      TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_abonnements_cabinet ON abonnements(cabinet_id);

-- Journal des analyses IA réussies (sert au quota de l'abonnement)
CREATE TABLE IF NOT EXISTS analyses_log (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  cabinet_id  INTEGER NOT NULL REFERENCES cabinets(id) ON DELETE CASCADE,
  plan_id     INTEGER REFERENCES plans(id) ON DELETE SET NULL,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_analyses_log ON analyses_log(cabinet_id, created_at);

-- Invitations de collaborateurs (lien à usage unique, valable 7 jours)
CREATE TABLE IF NOT EXISTS invitations (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  cabinet_id   INTEGER NOT NULL REFERENCES cabinets(id) ON DELETE CASCADE,
  email        TEXT NOT NULL COLLATE NOCASE,
  nom          TEXT,
  role         TEXT NOT NULL DEFAULT 'membre' CHECK (role IN ('admin', 'membre')),
  token_hash   TEXT NOT NULL UNIQUE,
  expires_at   TEXT NOT NULL,
  accepted_at  TEXT,
  created_by   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_invitations_cabinet ON invitations(cabinet_id);

-- Factures (issues d'un devis accepté). Une facture émise n'est plus modifiable : on l'annule.
CREATE TABLE IF NOT EXISTS factures (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  cabinet_id      INTEGER NOT NULL REFERENCES cabinets(id) ON DELETE CASCADE,
  devis_id        INTEGER NOT NULL REFERENCES devis(id) ON DELETE RESTRICT,
  numero          TEXT NOT NULL,
  type            TEXT NOT NULL CHECK (type IN ('totale', 'acompte')),
  pourcentage     REAL NOT NULL DEFAULT 100,
  date_facture    TEXT NOT NULL DEFAULT (date('now')),
  date_echeance   TEXT NOT NULL,
  statut          TEXT NOT NULL DEFAULT 'emise' CHECK (statut IN ('emise', 'payee', 'annulee')),
  client_nom      TEXT NOT NULL,      -- copie figée au moment de l'émission
  client_adresse  TEXT,
  client_ice      TEXT,
  taux_tva        REAL NOT NULL,
  total_ht        REAL NOT NULL,
  total_tva       REAL NOT NULL,
  total_ttc       REAL NOT NULL,
  notes           TEXT,
  annulee_le      TEXT,
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (cabinet_id, numero)
);
CREATE INDEX IF NOT EXISTS idx_factures_devis ON factures(devis_id);

CREATE TABLE IF NOT EXISTS lignes_factures (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  facture_id     INTEGER NOT NULL REFERENCES factures(id) ON DELETE CASCADE,
  lot            TEXT,
  designation    TEXT NOT NULL,
  unite          TEXT NOT NULL,
  quantite       REAL NOT NULL,
  prix_unitaire  REAL NOT NULL,
  total          REAL NOT NULL,
  ordre          INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS paiements (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  facture_id     INTEGER NOT NULL REFERENCES factures(id) ON DELETE CASCADE,
  date_paiement  TEXT NOT NULL,
  montant        REAL NOT NULL CHECK (montant > 0),
  mode           TEXT NOT NULL CHECK (mode IN ('virement', 'cheque', 'especes', 'effet', 'carte')),
  reference      TEXT,
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_paiements_facture ON paiements(facture_id);
