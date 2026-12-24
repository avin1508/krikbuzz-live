// Predictions and leaderboard (M4): locking, one per fan per over, scoring, ranks, live push.
import http from 'node:http';
import request from 'supertest';
import { WebSocket } from 'ws';
import { createApp } from '../../src/app.js';
import { Ball } from '../../src/modules/match/ball.model.js';
import { seedDemoMatch } from '../../src/modules/match/match.service.js';
import { Prediction } from '../../src/modules/predictions/prediction.model.js';
import { messagesAfterBall, scoreFinishedOvers } from '../../src/modules/predictions/prediction.service.js';
import { completesOver } from '../../src/modules/predictions/prediction.rules.js';
import { attachWebSocket } from '../../src/modules/realtime/wsServer.js';
import { forgetLatestForTests } from '../../src/modules/realtime/hub.js';
import { Simulator } from '../../src/modules/simulator/simulator.js';
import { connectTestDb, clearTestDb, disconnectTestDb } from '../setup/db.js';

const app = createApp();
let seq = 0;

// Signs up a fan and returns their token.
async function newFan(name) {
  const res = await request(app)
    .post('/api/auth/signup')
    .send({ email: `${name.toLowerCase()}@example.com`, password: 'password123', name });
  return { token: res.body.token, id: res.body.user.id };
}

function predict(token, body, matchId = 'demo') {
  const req = request(app).post(`/api/matches/${matchId}/predictions`);
  if (token) req.set('Authorization', `Bearer ${token}`);
  return body === undefined ? req : req.send(body);
}

function leaderboard(matchId = 'demo') {
  return request(app).get(`/api/matches/${matchId}/leaderboard`);
}

// Stores one ball. legalBalls is the innings total after this ball.
function addBall({ matchNumber = 1, innings = 1, over, legalBalls, runs = 0, extras = null, endOfInnings = false }) {
  seq += 1;
  return Ball.create({
    matchId: 'demo', seq, matchNumber, innings, over, battingTeam: 'MUM',
    batter: 'a', nonStriker: 'b', bowler: 'c', runs, extras, legal: !extras,
    score: { runs: 0, wickets: 0, legalBalls }, endOfInnings,
  });
}

// Bowls a whole over (6 legal balls) with these runs off the bat.
async function addOver(over, runsPerBall, { matchNumber = 1, innings = 1 } = {}) {
  let last;
  for (let i = 0; i < 6; i += 1) {
    last = await addBall({ matchNumber, innings, over, legalBalls: over * 6 + i + 1, runs: runsPerBall[i] ?? 0 });
  }
  return last.toJSON();
}

async function pointsOf(userId) {
  return (await Prediction.find({ userId }).lean()).map((p) => p.points);
}

beforeAll(async () => {
  await connectTestDb();
  await Promise.all([Ball.init(), Prediction.init()]); // unique indexes active
});
beforeEach(async () => {
  await clearTestDb();
  await seedDemoMatch();
  seq = 0;
});
afterAll(disconnectTestDb);

describe('POST /api/matches/:id/predictions: input', () => {
  test('401 without a token', async () => {
    const res = await predict(null, { innings: 1, over: 0, bucket: '0-5' });
    expect(res.status).toBe(401);
  });

  test.each([
    ['no body', undefined],
    ['unknown bucket', { innings: 1, over: 0, bucket: '5-10' }],
    ['innings 3', { innings: 3, over: 0, bucket: '0-5' }],
    ['negative over', { innings: 1, over: -1, bucket: '0-5' }],
    ['over 20 (only 0-19 exist)', { innings: 1, over: 20, bucket: '0-5' }],
    ['over as text', { innings: 1, over: '0', bucket: '0-5' }],
  ])('400 for %s', async (_name, body) => {
    const { token } = await newFan('Asha');
    const res = await predict(token, body);
    expect(res.status).toBe(400);
  });

  test('404 for an unknown match', async () => {
    const { token } = await newFan('Asha');
    const res = await predict(token, { innings: 1, over: 0, bucket: '0-5' }, 'nope');
    expect(res.status).toBe(404);
  });
});

describe('POST /api/matches/:id/predictions: locking', () => {
  test('before the first ball, over 0 is open', async () => {
    const { token } = await newFan('Asha');
    const res = await predict(token, { innings: 1, over: 0, bucket: '6-10' });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ prediction: { matchNumber: 1, innings: 1, over: 0, bucket: '6-10' } });
  });

  test('the first ball of an over locks it; the next over opens', async () => {
    const { token } = await newFan('Asha');
    await addBall({ over: 0, legalBalls: 1 });

    const locked = await predict(token, { innings: 1, over: 0, bucket: '0-5' });
    expect(locked.status).toBe(409);
    expect(locked.body.open).toEqual({ matchNumber: 1, innings: 1, over: 1 });

    const next = await predict(token, { innings: 1, over: 1, bucket: '0-5' });
    expect(next.status).toBe(201);
  });

  test('a wide as the first ball also locks the over', async () => {
    const { token } = await newFan('Asha');
    await addOver(0, []);
    await addBall({ over: 1, legalBalls: 6, extras: { type: 'wide', runs: 1 } });

    const res = await predict(token, { innings: 1, over: 1, bucket: '0-5' });
    expect(res.status).toBe(409);
  });

  test('overs further ahead are not open yet', async () => {
    const { token } = await newFan('Asha');
    const res = await predict(token, { innings: 1, over: 5, bucket: '0-5' });
    expect(res.status).toBe(409);
  });

  test('after innings 1 ends, over 0 of innings 2 is open', async () => {
    const { token } = await newFan('Asha');
    await addBall({ over: 19, legalBalls: 120, endOfInnings: true });

    expect((await predict(token, { innings: 1, over: 20 - 1, bucket: '0-5' })).status).toBe(409);
    const res = await predict(token, { innings: 2, over: 0, bucket: '0-5' });
    expect(res.status).toBe(201);
    expect(res.body.prediction.innings).toBe(2);
  });
});

describe('POST /api/matches/:id/predictions: one per fan per over', () => {
  test('a second prediction for the same over is refused', async () => {
    const { token } = await newFan('Asha');
    await predict(token, { innings: 1, over: 0, bucket: '0-5' });
    const again = await predict(token, { innings: 1, over: 0, bucket: '11+' });

    expect(again.status).toBe(409);
    expect(await Prediction.countDocuments()).toBe(1);
  });

  test('five requests at the same moment save exactly one', async () => {
    const { token } = await newFan('Asha');
    const results = await Promise.all(
      ['0-5', '6-10', '11+', '0-5', '6-10'].map((bucket) => predict(token, { innings: 1, over: 0, bucket })),
    );

    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(4);
    expect(await Prediction.countDocuments()).toBe(1);
  });

  test('different fans can predict the same over', async () => {
    const a = await newFan('Asha');
    const b = await newFan('Bilal');
    expect((await predict(a.token, { innings: 1, over: 0, bucket: '0-5' })).status).toBe(201);
    expect((await predict(b.token, { innings: 1, over: 0, bucket: '0-5' })).status).toBe(201);
  });
});

describe('scoring after the over', () => {
  test('10 for the right bucket, 3 for the next one, 0 otherwise (extras count)', async () => {
    const a = await newFan('Asha');
    const b = await newFan('Bilal');
    const c = await newFan('Chen');
    await predict(a.token, { innings: 1, over: 0, bucket: '0-5' });
    await predict(b.token, { innings: 1, over: 0, bucket: '6-10' });
    await predict(c.token, { innings: 1, over: 0, bucket: '11+' });

    // 4 off the bat + a wide (1) = 5 runs → bucket 0-5
    await addBall({ over: 0, legalBalls: 0, extras: { type: 'wide', runs: 1 } });
    const last = await addOver(0, [4]);
    const messages = await messagesAfterBall(last);

    expect(await pointsOf(a.id)).toEqual([10]);
    expect(await pointsOf(b.id)).toEqual([3]);
    expect(await pointsOf(c.id)).toEqual([0]);
    expect(messages[0]).toEqual({ type: 'over_scored', matchId: 'demo', matchNumber: 1, innings: 1, over: 0, runs: 5, bucket: '0-5' });
    expect(messages[1].type).toBe('leaderboard');
    expect(messages[1].leaderboard.map((r) => [r.name, r.points])).toEqual([['Asha', 10], ['Bilal', 3], ['Chen', 0]]);
  });

  test('nothing is scored before the over ends', async () => {
    const a = await newFan('Asha');
    await predict(a.token, { innings: 1, over: 0, bucket: '0-5' });
    const ball = (await addBall({ over: 0, legalBalls: 1 })).toJSON();

    expect(await messagesAfterBall(ball)).toEqual([]);
    expect(await pointsOf(a.id)).toEqual([null]);
  });

  test('scoring the same over twice changes nothing', async () => {
    const a = await newFan('Asha');
    await predict(a.token, { innings: 1, over: 0, bucket: '0-5' });
    const last = await addOver(0, [1]);

    await messagesAfterBall(last);
    expect(await messagesAfterBall(last)).toEqual([]);
    expect(await pointsOf(a.id)).toEqual([10]);
  });

  test('an over missed earlier (leader crash) is scored with the next one', async () => {
    const a = await newFan('Asha');
    await predict(a.token, { innings: 1, over: 0, bucket: '0-5' });
    await addOver(0, [1]); // pretend nobody scored this over
    await predict(a.token, { innings: 1, over: 1, bucket: '11+' });
    const last = await addOver(1, [6, 6]);

    const scored = await scoreFinishedOvers('demo', last);
    expect(scored.map((s) => s.over).sort()).toEqual([0, 1]);
    expect((await pointsOf(a.id)).sort()).toEqual([10, 10]);
  });

  test('an over that was never bowled scores 0', async () => {
    const a = await newFan('Asha');
    await addBall({ over: 4, legalBalls: 25 });
    await predict(a.token, { innings: 1, over: 5, bucket: '0-5' });
    // All out in over 4: over 5 never happens.
    const last = (await addBall({ over: 4, legalBalls: 26, endOfInnings: true })).toJSON();
    await scoreFinishedOvers('demo', last);
    await addOver(0, [], { innings: 2 });
    await scoreFinishedOvers('demo', { matchNumber: 1, innings: 2, over: 0 });

    expect(await pointsOf(a.id)).toEqual([0]);
  });

  test('works with the real simulator: a full over ends and gets scored', async () => {
    const a = await newFan('Asha');
    await predict(a.token, { innings: 1, over: 0, bucket: '6-10' });
    const sim = new Simulator('demo');
    await sim.init();

    let ball;
    do ball = await sim.bowlOne(); while (!completesOver(ball));
    const messages = await messagesAfterBall(ball);

    expect(ball.over).toBe(0);
    expect(messages[0].over).toBe(0);
    expect([0, 3, 10]).toContain((await pointsOf(a.id))[0]);
  });
});

describe('GET /api/matches/:id/leaderboard', () => {
  test('public, totals across overs and matches, ties share a rank', async () => {
    const a = await newFan('Asha');
    const b = await newFan('Bilal');
    const c = await newFan('Chen');
    const d = await newFan('Dev');
    await Prediction.insertMany([
      { matchId: 'demo', userId: a.id, userName: 'Asha', matchNumber: 1, innings: 1, over: 0, bucket: '0-5', points: 10 },
      { matchId: 'demo', userId: a.id, userName: 'Asha', matchNumber: 2, innings: 1, over: 0, bucket: '0-5', points: 3 },
      { matchId: 'demo', userId: b.id, userName: 'Bilal', matchNumber: 1, innings: 1, over: 0, bucket: '0-5', points: 10 },
      { matchId: 'demo', userId: c.id, userName: 'Chen', matchNumber: 1, innings: 1, over: 0, bucket: '11+', points: 10 },
      { matchId: 'demo', userId: d.id, userName: 'Dev', matchNumber: 2, innings: 1, over: 1, bucket: '11+', points: null },
    ]);

    const res = await leaderboard();

    expect(res.status).toBe(200);
    expect(res.body.leaderboard).toEqual([
      { rank: 1, userId: a.id, name: 'Asha', points: 13, predictions: 2 },
      { rank: 2, userId: b.id, name: 'Bilal', points: 10, predictions: 1 },
      { rank: 2, userId: c.id, name: 'Chen', points: 10, predictions: 1 },
      { rank: 4, userId: d.id, name: 'Dev', points: 0, predictions: 1 }, // predicted, not scored yet
    ]);
  });

  test('empty list when nobody has predicted', async () => {
    const res = await leaderboard();
    expect(res.body).toEqual({ leaderboard: [] });
  });

  test('404 for an unknown match', async () => {
    expect((await leaderboard('nope')).status).toBe(404);
  });
});

describe('live push over WebSocket', () => {
  test('over_scored and leaderboard messages reach every connected fan', async () => {
    forgetLatestForTests();
    let push;
    const server = http.createServer(app);
    const wss = attachWebSocket(server, (onMessage) => {
      push = onMessage; // stands in for Redis: we deliver messages by hand
      return () => {};
    });
    await new Promise((resolve) => server.listen(0, resolve));
    const url = `ws://localhost:${server.address().port}/ws?matchId=demo`;

    const fans = await Promise.all(
      [1, 2].map(
        () =>
          new Promise((resolve) => {
            const ws = new WebSocket(url);
            ws.messages = [];
            ws.on('message', (data) => {
              ws.messages.push(JSON.parse(data));
              if (ws.messages.at(-1).type === 'scoreboard') resolve(ws); // joined
            });
          }),
      ),
    );

    push({ type: 'over_scored', matchId: 'demo', matchNumber: 1, innings: 1, over: 0, runs: 5, bucket: '0-5' });
    push({ type: 'leaderboard', matchId: 'demo', leaderboard: [{ rank: 1, name: 'Asha', points: 10 }] });
    push({ type: 'leaderboard', matchId: 'other', leaderboard: [] }); // another match: not sent here
    await new Promise((r) => setTimeout(r, 200));

    for (const ws of fans) {
      const types = ws.messages.map((m) => m.type).filter((t) => t !== 'hello' && t !== 'scoreboard');
      expect(types).toEqual(['over_scored', 'leaderboard']);
      ws.close();
    }
    wss.close();
    await new Promise((resolve) => server.close(resolve));
  });
});
