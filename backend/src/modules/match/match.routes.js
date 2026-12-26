import { Router } from 'express';
import { requireAuth, requireRole } from '../auth/auth.middleware.js';
import { listMatchesHandler, matchDetailHandler, ballsSinceHandler, simulateHandler } from './match.controller.js';
import { makePredictionHandler, leaderboardHandler } from '../predictions/prediction.controller.js';
import { listChatHandler, postChatHandler } from '../chat/chat.controller.js';
import { askHandler } from '../ask/ask.controller.js';

export const matchRouter = Router();

matchRouter.get('/', listMatchesHandler);
matchRouter.get('/:id', matchDetailHandler);
matchRouter.get('/:id/balls', ballsSinceHandler);
matchRouter.post('/:id/simulate', requireAuth, requireRole('admin'), simulateHandler);

// Predictions (M4): any logged-in user may predict; the leaderboard is public.
matchRouter.post('/:id/predictions', requireAuth, makePredictionHandler);
matchRouter.get('/:id/leaderboard', leaderboardHandler);

// Fan chat (M5): anyone can read, logged-in users can post.
matchRouter.get('/:id/chat', listChatHandler);
matchRouter.post('/:id/chat', requireAuth, postChatHandler);

// Ask the match (M6b): public, rate limited per IP.
matchRouter.post('/:id/ask', askHandler);
