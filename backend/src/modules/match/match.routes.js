import { Router } from 'express';
import { requireAuth, requireRole } from '../auth/auth.middleware.js';
import { listMatchesHandler, matchDetailHandler, ballsSinceHandler, simulateHandler } from './match.controller.js';

export const matchRouter = Router();

matchRouter.get('/', listMatchesHandler);
matchRouter.get('/:id', matchDetailHandler);
matchRouter.get('/:id/balls', ballsSinceHandler);
matchRouter.post('/:id/simulate', requireAuth, requireRole('admin'), simulateHandler);
