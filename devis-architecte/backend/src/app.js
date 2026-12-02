import express from 'express';
import cors from 'cors';
import { config } from './config.js';
import authRoutes from './routes/auth.js';
import cabinetRoutes from './routes/cabinet.js';
import clientsRoutes from './routes/clients.js';
import projetsRoutes from './routes/projets.js';
import { plans, plansDuProjet } from './routes/plans.js';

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

  app.use('/api', (_req, res) => res.status(404).json({ error: 'Route introuvable' }));
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    const status = err.status || 500;
    if (status >= 500) console.error(err);
    res.status(status).json({ error: status >= 500 ? 'Erreur serveur' : err.message });
  });
  return app;
}
