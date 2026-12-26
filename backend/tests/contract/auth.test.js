// Contract tests: real HTTP requests against the Express app, exact shapes from the brief.
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { User } from '../../src/modules/auth/user.model.js';
import { seedUsers } from '../../src/modules/auth/seedUsers.js';
import { connectTestDb, clearTestDb, disconnectTestDb } from '../setup/db.js';

const app = createApp();
const fan = { email: 'Fan@Example.com', password: 'fanpass123', name: 'Riya' };

function signup(body) {
  return request(app).post('/api/auth/signup').send(body);
}

function login(body) {
  return request(app).post('/api/auth/login').send(body);
}

beforeAll(connectTestDb);
beforeEach(clearTestDb);
afterAll(disconnectTestDb);

describe('GET /api/health', () => {
  test('returns { status: "ok" }', async () => {
    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });
});

describe('POST /api/auth/signup', () => {
  test('creates a fan and returns { token, user }', async () => {
    const res = await signup(fan);

    expect(res.status).toBe(200);
    expect(typeof res.body.token).toBe('string');
    expect(res.body.user).toEqual({
      id: expect.any(String),
      email: 'fan@example.com', // stored lowercase
      name: 'Riya',
      role: 'fan',
    });
  });

  test('never returns or stores the plain password', async () => {
    const res = await signup(fan);
    const saved = await User.findOne({ email: 'fan@example.com' });

    expect(res.body.user.passwordHash).toBeUndefined();
    expect(saved.passwordHash).not.toBe(fan.password);
    expect(saved.passwordHash.startsWith('$2')).toBe(true); // bcrypt hash
  });

  test('ignores role in the body, so nobody can sign up as admin', async () => {
    const res = await signup({ ...fan, role: 'admin' });

    expect(res.status).toBe(200);
    expect(res.body.user.role).toBe('fan');
  });

  test('rejects a duplicate email (any letter case) with 409', async () => {
    await signup(fan);
    const res = await signup({ ...fan, email: 'FAN@example.com' });

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: 'Email is already registered' });
  });

  test.each([
    ['bad email', { ...fan, email: 'not-an-email' }],
    ['short password', { ...fan, password: 'short' }],
    ['password over 72 bytes', { ...fan, password: 'a'.repeat(73) }],
    ['missing name', { ...fan, name: '   ' }],
    ['empty body', {}],
  ])('rejects %s with 400', async (label, body) => {
    const res = await signup(body);

    expect(res.status).toBe(400);
    expect(typeof res.body.error).toBe('string');
  });
});

describe('POST /api/auth/login', () => {
  beforeEach(() => signup(fan));

  test('returns { token, user } for the right password', async () => {
    const res = await login({ email: 'fan@example.com', password: fan.password });

    expect(res.status).toBe(200);
    expect(typeof res.body.token).toBe('string');
    expect(res.body.user.email).toBe('fan@example.com');
  });

  test('wrong password and unknown email give the same 401', async () => {
    const wrongPassword = await login({ email: 'fan@example.com', password: 'wrongpass1' });
    const unknownEmail = await login({ email: 'nobody@example.com', password: fan.password });

    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(wrongPassword.body).toEqual(unknownEmail.body);
  });

  test('missing fields give 400', async () => {
    const res = await login({ email: 'fan@example.com' });

    expect(res.status).toBe(400);
  });
});

describe('GET /api/auth/me', () => {
  test('returns the user for a valid Bearer token', async () => {
    const { body } = await signup(fan);
    const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${body.token}`);

    expect(res.status).toBe(200);
    expect(res.body.user).toEqual(body.user);
  });

  test('401 without a token', async () => {
    const res = await request(app).get('/api/auth/me');

    expect(res.status).toBe(401);
  });

  test('401 with a fake token', async () => {
    const res = await request(app).get('/api/auth/me').set('Authorization', 'Bearer abc.def.ghi');

    expect(res.status).toBe(401);
  });
});

describe('test account seed', () => {
  test('creates the admin and demo fan from env, and running it again does not duplicate them', async () => {
    await seedUsers();
    await seedUsers();

    expect(await User.countDocuments({ role: 'admin' })).toBe(1);
    expect(await User.countDocuments({ role: 'fan' })).toBe(1);

    const admin = await login({ email: 'admin@test.dev', password: 'admin-pass-123' });
    expect(admin.status).toBe(200);
    expect(admin.body.user.role).toBe('admin');

    const fan = await login({ email: 'fan@test.dev', password: 'fan-pass-123' });
    expect(fan.status).toBe(200);
    expect(fan.body.user.role).toBe('fan');
  });
});

describe('error handling', () => {
  test('broken JSON gives 400 JSON, not a crash', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email": ');

    expect(res.status).toBe(400);
    expect(typeof res.body.error).toBe('string');
  });

  test('unknown /api route gives 404 JSON', async () => {
    const res = await request(app).get('/api/nope');

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Not found' });
  });
});
