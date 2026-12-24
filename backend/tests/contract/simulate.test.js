// POST /api/matches/:id/simulate: admin only, and commands reach the running simulator.
import { EventEmitter } from 'node:events';
import { jest } from '@jest/globals';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { Ball } from '../../src/modules/match/ball.model.js';
import { Match } from '../../src/modules/match/match.model.js';
import { seedDemoMatch } from '../../src/modules/match/match.service.js';
import { matchEvents } from '../../src/modules/match/match.events.js';
import { seedUsers } from '../../src/modules/auth/seedUsers.js';
import { Simulator } from '../../src/modules/simulator/simulator.js';
import { onCommand, sendCommand, useRedisForCommands } from '../../src/modules/simulator/control.js';
import { connectTestDb, clearTestDb, disconnectTestDb } from '../setup/db.js';

const app = createApp();
let adminToken;
let fanToken;

async function tokenFor(email, password) {
  const res = await request(app).post('/api/auth/login').send({ email, password });
  return res.body.token;
}

function simulate(body, token = adminToken, matchId = 'demo') {
  const req = request(app).post(`/api/matches/${matchId}/simulate`);
  if (token) req.set('Authorization', `Bearer ${token}`);
  return body === undefined ? req : req.send(body);
}

// Resolves with the balls the simulator announces during `ms` milliseconds.
function ballsDuring(ms) {
  const balls = [];
  const listener = ({ ball }) => balls.push(ball);
  matchEvents.on('ball', listener);
  return new Promise((resolve) => {
    setTimeout(() => {
      matchEvents.off('ball', listener);
      resolve(balls);
    }, ms);
  });
}

beforeAll(async () => {
  await connectTestDb();
  await Ball.init();
});
beforeEach(async () => {
  await clearTestDb();
  await seedDemoMatch();
  await seedUsers();
  adminToken = await tokenFor(process.env.ADMIN_EMAIL, process.env.ADMIN_PASSWORD);
  fanToken = await tokenFor(process.env.DEMO_FAN_EMAIL, process.env.DEMO_FAN_PASSWORD);
});
afterAll(disconnectTestDb);

describe('POST /api/matches/:id/simulate: who may call it', () => {
  test('401 without a token', async () => {
    const res = await simulate({ action: 'status' }, null);
    expect(res.status).toBe(401);
  });

  test('403 for a fan', async () => {
    const res = await simulate({ action: 'status' }, fanToken);
    expect(res.status).toBe(403);
  });

  test('404 for an unknown match (admin)', async () => {
    const res = await simulate({ action: 'status' }, adminToken, 'nope');
    expect(res.status).toBe(404);
  });
});

describe('POST /api/matches/:id/simulate: actions', () => {
  test('status returns the current settings', async () => {
    await Ball.create({
      matchId: 'demo', seq: 7, matchNumber: 1, innings: 1, over: 0, battingTeam: 'MUM',
      batter: 'a', nonStriker: 'b', bowler: 'c', runs: 1, legal: true,
      score: { runs: 1, wickets: 0, legalBalls: 1 },
    });
    const match = await Match.findById('demo').lean();
    const res = await simulate({ action: 'status' });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      action: 'status',
      simulator: { intervalMs: match.simSpeedMs, lastSeq: 7, connections: 0 },
    });
  });

  test('speed saves the new interval and sends the command', async () => {
    const commands = [];
    onCommand((c) => commands.push(c));

    const res = await simulate({ action: 'speed', intervalMs: 1500 });

    expect(res.status).toBe(202);
    expect(res.body.simulator.intervalMs).toBe(1500);
    expect((await Match.findById('demo').lean()).simSpeedMs).toBe(1500);
    expect(commands).toContainEqual({ matchId: 'demo', action: 'speed', intervalMs: 1500 });
  });

  test('next sends a "bowl now" command', async () => {
    const commands = [];
    onCommand((c) => commands.push(c));

    const res = await simulate({ action: 'next' });

    expect(res.status).toBe(202);
    expect(commands).toContainEqual({ matchId: 'demo', action: 'next' });
  });

  test.each([
    ['no body', undefined],
    ['unknown action', { action: 'pause' }],
    ['interval too fast', { action: 'speed', intervalMs: 500 }],
    ['interval slower than 3 s', { action: 'speed', intervalMs: 3001 }],
    ['interval as text', { action: 'speed', intervalMs: '1500' }],
    ['interval with decimals', { action: 'speed', intervalMs: 1500.5 }],
  ])('400 for %s', async (_name, body) => {
    const res = await simulate(body);
    expect(res.status).toBe(400);
    expect((await Match.findById('demo').lean()).simSpeedMs).not.toBe(500);
  });
});

describe('Simulator.handleCommand', () => {
  let sim;
  afterEach(() => sim?.stop());

  test('next bowls a ball straight away, and only one even if sent twice at once', async () => {
    sim = new Simulator('demo');
    await sim.start(); // next timed ball is 2.5–3 s away
    const create = jest.spyOn(Ball, 'create');
    const during = ballsDuring(800);

    sim.handleCommand({ matchId: 'demo', action: 'next' });
    sim.handleCommand({ matchId: 'demo', action: 'next' }); // arrives while the first is saving

    const balls = await during;
    expect(balls.map((b) => b.seq)).toEqual([1]);
    // The unique index would also stop a duplicate, but the second save should not even be tried.
    expect(create).toHaveBeenCalledTimes(1);
    create.mockRestore();
  });

  test('speed changes the interval used for the next balls', async () => {
    sim = new Simulator('demo');
    await sim.start();
    sim.handleCommand({ matchId: 'demo', action: 'speed', intervalMs: 1000 });
    expect(sim.match.simSpeedMs).toBe(1000);
  });

  test('a simulator that is not running (not the leader) ignores commands', async () => {
    sim = new Simulator('demo');
    await sim.init(); // loaded but not started, like a follower instance
    const during = ballsDuring(500);

    sim.handleCommand({ matchId: 'demo', action: 'next' });
    sim.handleCommand({ matchId: 'demo', action: 'speed', intervalMs: 1000 });

    expect(await during).toEqual([]);
    expect(sim.match.simSpeedMs).not.toBe(1000);
  });

  test('commands for another match are ignored', async () => {
    sim = new Simulator('demo');
    await sim.start();
    sim.handleCommand({ matchId: 'other', action: 'speed', intervalMs: 1000 });
    expect(sim.match.simSpeedMs).not.toBe(1000);
  });
});

// Last in this file: it switches the module to Redis for the remaining tests.
describe('commands through Redis', () => {
  test('a command sent on one instance reaches every instance', async () => {
    const redisServer = new EventEmitter(); // stands in for Redis: publish → every subscriber
    const publisher = {
      publish: async (channel, data) => redisServer.emit('publish', channel, data),
    };
    const subscriber = new EventEmitter();
    subscriber.subscribe = async () => {
      redisServer.on('publish', (channel, data) => subscriber.emit('message', channel, data));
    };

    useRedisForCommands(publisher, subscriber);
    const received = [];
    onCommand((c) => received.push(c));
    await Promise.resolve(); // let subscribe() finish

    await sendCommand({ matchId: 'demo', action: 'next' });
    subscriber.emit('message', 'match:demo', '{"type":"ball"}'); // other channels are ignored

    expect(received).toEqual([{ matchId: 'demo', action: 'next' }]);
  });
});
