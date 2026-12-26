// Builds the Express app. Kept apart from server.js so tests can use the app
// without opening a real port.
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import helmet from 'helmet';
import { authRouter } from './modules/auth/auth.routes.js';
import { matchRouter } from './modules/match/match.routes.js';
import { notFound, errorHandler } from './common/errors.js';

// The built React app (npm run build in frontend/). In production the API serves it,
// so the site, the API and the WebSocket share one address (no CORS needed).
// In development Vite serves the frontend instead, and this folder may not exist.
const FRONTEND_DIST = path.resolve(import.meta.dirname, '../../frontend/dist');

export function createApp() {
  const app = express();

  // In production a proxy (Render's, or Caddy) sits in front: trust its X-Forwarded-For
  // so req.ip is the fan's IP (used by the "Ask the match" rate limit).
  app.set('trust proxy', 1);
  app.use(helmet()); // safe default security headers
  app.use(express.json({ limit: '10kb' })); // no request of ours needs a bigger body

  app.get('/api/health', (req, res) => res.json({ status: 'ok' }));
  app.use('/api/auth', authRouter);
  app.use('/api/matches', matchRouter);
  app.use('/api', notFound); // unknown /api/... URL → 404 JSON

  if (fs.existsSync(FRONTEND_DIST)) {
    // Files like /assets/index-abc123.js. Their names change on every build, so browsers may cache them.
    app.use(express.static(FRONTEND_DIST, { index: false, maxAge: '1y' }));
    // Any other page (/, /match/demo, /login...) is the React app; React Router picks the page.
    app.use((req, res, next) => {
      if (req.method !== 'GET') return next();
      res.set('Cache-Control', 'no-cache'); // always fetch the newest index.html after a deploy
      res.sendFile(path.join(FRONTEND_DIST, 'index.html'));
    });
  }

  app.use(errorHandler); // must be last
  return app;
}
