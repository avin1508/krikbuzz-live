import { Router } from 'express';
import { listMatchesHandler, matchDetailHandler, ballsSinceHandler } from './match.controller.js';

export const matchRouter = Router();

matchRouter.get('/', listMatchesHandler);
matchRouter.get('/:id', matchDetailHandler);
matchRouter.get('/:id/balls', ballsSinceHandler);
