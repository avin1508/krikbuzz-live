// Thin layer: take data from the request, call the service, send the result.
import * as authService from './auth.service.js';

export async function signupHandler(req, res) {
  res.json(await authService.signup(req.body));
}

export async function loginHandler(req, res) {
  res.json(await authService.login(req.body));
}

export async function meHandler(req, res) {
  res.json({ user: await authService.getUserById(req.user.id) });
}
