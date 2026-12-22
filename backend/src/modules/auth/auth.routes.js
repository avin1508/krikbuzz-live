import { Router } from 'express';
import { requireAuth } from './auth.middleware.js';
import { signupHandler, loginHandler, meHandler } from './auth.controller.js';

export const authRouter = Router();

authRouter.post('/signup', signupHandler);
authRouter.post('/login', loginHandler);
authRouter.get('/me', requireAuth, meHandler);
