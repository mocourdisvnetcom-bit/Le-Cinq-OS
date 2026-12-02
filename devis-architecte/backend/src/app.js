import express from 'express';
import cors from 'cors';
import { config } from './config.js';
import { HttpError } from './httpError.js';
import authRoutes from './routes/auth.js';
import cabinetRoutes from './routes/cabinet.js';
import clientsRoutes from './routes/clients.js';
import projetsRoutes from './routes/projets.js';
import { plans, plansDuProjet } from './routes/plans.js';
import devisRoutes, { quantites } from './routes/devis.js';
import materiauxRoutes from './routes/materiaux.js';
import abonnementRoutes from './routes/abonnement.js';
import { equipe, invitations } from './routes/equipe.js';
import tableauDeBord from './routes/tableauDeBord.js';
import facturesRoutes from './routes/factures.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 'loopback');
  app.use(cors({ origin: config.corsOrigin }));
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => res.json({ status: 'ok', app: 'devis-architecte' }));

  app.use('/api/auth', authRoutes);
  app.use('/api/cabinet', cabinetRoutes);
  app.use('/api/clients', clientsRoutes);
  app.use('/api/projets/:projetId/plans', plansDuProjet);
  app.use('/api/projets', projetsRoutes);
  app.use('/api/plans', plans);
  app.use('/api/plans', quantites);
  app.use('/api/devis', devisRoutes);
  app.use('/api/materiaux', materiauxRoutes);
  app.use('/api/abonnement', abonnementRoutes);
  app.use('/api/equipe', equipe);
  app.use('/api/factures', facturesRoutes);
  app.use('/api/tableau-de-bord', tableauDeBord);
  app.use('/api/invitations', invitations);

  app.use('/api', (_req, res) => res.status(404).json({ error: 'Route introuvable' }));
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    // Erreurs prévues (HttpError, erreurs 4xx d'Express) : message montré à l'utilisateur.
    const prevue = err instanceof HttpError || (err.status >= 400 && err.status < 500);
    if (!prevue) console.error(err);
    res.status(prevue ? err.status : 500).json({ error: prevue ? err.message : 'Erreur serveur' });
  });
  return app;
}
