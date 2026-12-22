import { HttpError } from '../../common/errors.js';
import { verifyToken } from './auth.service.js';

// Lets the request through only with a valid "Authorization: Bearer <token>" header.
// On success, req.user = { id, role, name } for the next handlers.
export function requireAuth(req, res, next) {
  const [scheme, token] = (req.headers.authorization || '').split(' ');
  if (scheme !== 'Bearer' || !token) return next(new HttpError(401, 'Login required'));

  try {
    const payload = verifyToken(token);
    req.user = { id: payload.sub, role: payload.role, name: payload.name };
    next();
  } catch {
    next(new HttpError(401, 'Invalid or expired token'));
  }
}

// Use after requireAuth. Logged in but wrong role → 403 (401 means "not logged in").
export function requireRole(role) {
  return (req, res, next) => {
    if (req.user?.role !== role) return next(new HttpError(403, 'Not allowed for your role'));
    next();
  };
}
