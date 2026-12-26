// Unit tests for the auth middleware: no HTTP server and no database, just the functions.
import jwt from 'jsonwebtoken';
import { requireAuth, requireRole } from '../../src/modules/auth/auth.middleware.js';

const SECRET = process.env.JWT_SECRET; // set in tests/setup/globalSetup.js

// Calls a middleware with a fake request and returns what it passed to next().
function run(middleware, req) {
  let passed = 'next was not called';
  middleware(req, {}, (err) => {
    passed = err;
  });
  return passed;
}

function withToken(token) {
  return { headers: { authorization: `Bearer ${token}` } };
}

describe('requireAuth', () => {
  test('valid token: sets req.user and calls next() with no error', () => {
    const token = jwt.sign({ role: 'fan', name: 'Riya' }, SECRET, { subject: 'user-1' });
    const req = withToken(token);

    expect(run(requireAuth, req)).toBeUndefined();
    expect(req.user).toEqual({ id: 'user-1', role: 'fan', name: 'Riya' });
  });

  test('no Authorization header: 401', () => {
    expect(run(requireAuth, { headers: {} }).status).toBe(401);
  });

  test('not a Bearer header: 401', () => {
    expect(run(requireAuth, { headers: { authorization: 'Basic abc' } }).status).toBe(401);
  });

  test('token signed with another secret: 401', () => {
    const token = jwt.sign({ role: 'admin' }, 'some-other-secret-that-is-long-enough', { subject: 'x' });

    expect(run(requireAuth, withToken(token)).status).toBe(401);
  });

  test('expired token: 401', () => {
    const expiredAt = Math.floor(Date.now() / 1000) - 10;
    const token = jwt.sign({ role: 'fan', exp: expiredAt }, SECRET, { subject: 'user-1' });

    expect(run(requireAuth, withToken(token)).status).toBe(401);
  });

  test('unsigned "alg: none" token claiming admin: 401', () => {
    const token = jwt.sign({ role: 'admin' }, null, { algorithm: 'none', subject: 'x' });

    expect(run(requireAuth, withToken(token)).status).toBe(401);
  });
});

describe('requireRole', () => {
  test('admin passes requireRole("admin")', () => {
    const req = { user: { id: '1', role: 'admin' } };

    expect(run(requireRole('admin'), req)).toBeUndefined();
  });

  test('fan gets 403 from requireRole("admin")', () => {
    const req = { user: { id: '1', role: 'fan' } };

    expect(run(requireRole('admin'), req).status).toBe(403);
  });
});
