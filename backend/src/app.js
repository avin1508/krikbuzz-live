// Builds the Express app. Kept apart from server.js so tests can use the app
// without opening a real port.
import express from 'express';
import helmet from 'helmet';
import { authRouter } from './modules/auth/auth.routes.js';
import { matchRouter } from './modules/match/match.routes.js';
import { notFound, errorHandler } from './common/errors.js';

export function createApp() {
  const app = express();

  // In production Caddy sits in front: trust its X-Forwarded-For so req.ip is the fan's IP.
  app.set('trust proxy', 1);
  app.use(helmet()); // safe default security headers
  app.use(express.json({ limit: '10kb' })); // no request of ours needs a bigger body

  app.get('/api/health', (req, res) => res.json({ status: 'ok' }));
  app.use('/api/auth', authRouter);
  app.use('/api/matches', matchRouter);

  app.use('/api', notFound); // unknown /api/... URL → 404 JSON
  app.use(errorHandler); // must be last
  return app;
}
