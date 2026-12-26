// Contract tests for matches and balls, plus the simulator against a real (in-memory) database.
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { Ball } from '../../src/modules/match/ball.model.js';
import { Match } from '../../src/modules/match/match.model.js';
import { loadLiveState, seedDemoMatch } from '../../src/modules/match/match.service.js';
import { matchEvents } from '../../src/modules/match/match.events.js';
import { Simulator } from '../../src/modules/simulator/simulator.js';
import { connectTestDb, clearTestDb, disconnectTestDb } from '../setup/db.js';

const app = createApp();

// A seeded random number generator: the same "random" balls on every test run.
function seededRandom(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

async function newSimulator(seed = 1) {
  const sim = new Simulator('demo', { random: seededRandom(seed) });
  await sim.init();
  return sim;
}

async function bowl(sim, count) {
  const balls = [];
  for (let i = 0; i < count; i += 1) balls.push(await sim.bowlOne());
  return balls;
}

beforeAll(async () => {
  await connectTestDb();
  await Ball.init(); // wait for the indexes, so the unique (matchId, seq) rule is active
});
beforeEach(async () => {
  await clearTestDb();
  await seedDemoMatch();
});
afterAll(disconnectTestDb);

describe('GET /api/matches', () => {
  test('lists the demo match with its live score', async () => {
    await bowl(await newSimulator(), 8);
    const res = await request(app).get('/api/matches');
    const last = await Ball.findOne().sort({ seq: -1 });

    expect(res.status).toBe(200);
    expect(res.body.matches).toHaveLength(1);
    expect(res.body.matches[0]).toMatchObject({
      id: 'demo',
      status: 'live',
      teams: [{ code: 'MUM' }, { code: 'CHE' }],
      score: { runs: last.score.runs, wickets: last.score.wickets },
    });
  });
});

describe('GET /api/matches/:id/balls?since=<seq>', () => {
  test('returns every ball after since, in seq order', async () => {
    await bowl(await newSimulator(), 10);
    const res = await request(app).get('/api/matches/demo/balls?since=4');

    expect(res.status).toBe(200);
    expect(res.body.balls.map((b) => b.seq)).toEqual([5, 6, 7, 8, 9, 10]);
  });

  test('without since, returns all balls; each ball has the contract fields and no Mongo internals', async () => {
    await bowl(await newSimulator(), 3);
    const res = await request(app).get('/api/matches/demo/balls');
    const ball = res.body.balls[0];

    expect(res.body.balls).toHaveLength(3);
    expect(Number.isInteger(ball.seq)).toBe(true);
    expect(ball).toMatchObject({ matchId: 'demo', matchNumber: 1, innings: 1, over: 0 });
    expect(ball.score).toEqual(expect.objectContaining({ runs: expect.any(Number), legalBalls: expect.any(Number) }));
    expect(ball._id).toBeUndefined();
    expect(ball.__v).toBeUndefined();
  });

  test('since after the latest ball returns an empty list', async () => {
    await bowl(await newSimulator(), 3);
    const res = await request(app).get('/api/matches/demo/balls?since=3');

    expect(res.body).toEqual({ balls: [] });
  });

  test.each(['abc', '-1', '2.5'])('since=%s gives 400', async (since) => {
    const res = await request(app).get(`/api/matches/demo/balls?since=${since}`);

    expect(res.status).toBe(400);
  });

  test('unknown match gives 404', async () => {
    const res = await request(app).get('/api/matches/nope/balls?since=0');

    expect(res.status).toBe(404);
  });
});

describe('GET /api/matches/:id', () => {
  test('scoreboard matches the score stored on the latest ball', async () => {
    const balls = await bowl(await newSimulator(), 15);
    const last = balls.at(-1);
    const res = await request(app).get('/api/matches/demo');

    expect(res.status).toBe(200);
    expect(res.body.scoreboard).toMatchObject(last.score);
    expect(res.body.balls.at(-1).seq).toBe(last.seq);
    expect(res.body.scoreboard.batters).toHaveLength(2);
  });

  test('state can be rebuilt as it was at an earlier seq (keeps reads in one request consistent)', async () => {
    const balls = await bowl(await newSimulator(), 10);
    const match = await Match.findById('demo').lean();
    const { state, lastSeq } = await loadLiveState(match, 5);

    expect(lastSeq).toBe(5);
    expect({ runs: state.runs, wickets: state.wickets, legalBalls: state.legalBalls }).toEqual(balls[4].score);
  });

  test('unknown match gives 404', async () => {
    const res = await request(app).get('/api/matches/nope');

    expect(res.status).toBe(404);
  });
});

describe('simulator', () => {
  test('seq goes up by exactly 1 with no gaps, and each ball is announced', async () => {
    const announced = [];
    const listener = ({ ball }) => announced.push(ball.seq);
    matchEvents.on('ball', listener);

    await bowl(await newSimulator(), 20);
    matchEvents.off('ball', listener);
    const seqs = (await Ball.find().sort({ seq: 1 })).map((b) => b.seq);

    expect(seqs).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    expect(announced).toEqual(seqs);
  });

  test('a restarted simulator continues the same innings from the database', async () => {
    const first = await newSimulator(1);
    await bowl(first, 30);
    const before = first.state;

    const restarted = await newSimulator(2); // fresh object: knows nothing, reads the DB
    expect(restarted.lastSeq).toBe(30);
    expect(restarted.state.runs).toBe(before.runs);
    expect(restarted.state.wickets).toBe(before.wickets);
    expect(restarted.state.striker).toBe(before.striker);

    const [next] = await bowl(restarted, 1);
    expect(next.seq).toBe(31);
  });

  test('the database refuses a duplicate seq', async () => {
    const [ball] = await bowl(await newSimulator(), 1);
    const { seq, ...rest } = ball;

    await expect(Ball.create({ ...rest, seq })).rejects.toMatchObject({ code: 11000 });
  });

  test('a full match ends with a result and the next match starts, seq never resetting', async () => {
    const sim = await newSimulator(3);
    const balls = [];
    while (sim.matchNumber === 1 || balls.at(-1).matchNumber === 1) {
      balls.push(...(await bowl(sim, 1)));
    }

    const firstInningsEnd = balls.find((b) => b.innings === 1 && b.endOfInnings);
    const matchEnd = balls.find((b) => b.result);
    const nextMatchFirst = balls.at(-1);

    expect(firstInningsEnd).toBeDefined();
    expect(matchEnd.innings).toBe(2);
    expect(matchEnd.result).toMatch(/won by|tied/);
    expect(nextMatchFirst).toMatchObject({ matchNumber: 2, innings: 1, seq: matchEnd.seq + 1 });
    // The team that batted second in match 1 bats first in match 2.
    expect(nextMatchFirst.battingTeam).not.toBe(balls[0].battingTeam);
  });
});
