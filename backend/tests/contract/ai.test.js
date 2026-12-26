// AI features against a real (in-memory) database, with fake AI replies (no real LLM calls):
// facts built from simulated balls, "Ask the match", commentary for an over, innings summaries.
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { Ball } from '../../src/modules/match/ball.model.js';
import { Match } from '../../src/modules/match/match.model.js';
import { seedDemoMatch } from '../../src/modules/match/match.service.js';
import { buildFacts } from '../../src/modules/ask/facts.js';
import { askMatch, REFUSAL } from '../../src/modules/ask/ask.service.js';
import { aiCommentaryForOver } from '../../src/modules/ai/commentary.js';
import { inningsSummaryAfterBall } from '../../src/modules/ai/summary.js';
import { InningsSummary } from '../../src/modules/ai/inningsSummary.model.js';
import { resetRateLimitForTests } from '../../src/modules/chat/rateLimit.js';
import { completesOver } from '../../src/modules/predictions/prediction.rules.js';
import { Simulator } from '../../src/modules/simulator/simulator.js';
import { connectTestDb, clearTestDb, disconnectTestDb } from '../setup/db.js';

const app = createApp();
const AI_ON = () => true;
const WATCHED = async () => true;

function seededRandom(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Bowls until `stop(ball)` is true; returns every ball.
async function bowlUntil(stop) {
  const sim = new Simulator('demo', { random: seededRandom(3) });
  await sim.init();
  const balls = [];
  let ball;
  do {
    ball = await sim.bowlOne();
    balls.push(ball);
  } while (!stop(ball));
  return balls;
}

beforeAll(connectTestDb);
beforeEach(async () => {
  await clearTestDb();
  await seedDemoMatch();
  resetRateLimitForTests();
});
afterAll(disconnectTestDb);

describe('facts from stored balls', () => {
  test('a whole innings adds up: batters + extras = team runs, bowlers = team runs and wickets', async () => {
    const balls = await bowlUntil((b) => b.endOfInnings);
    const match = await Match.findById('demo').lean();
    const [inn] = buildFacts(match, 1, balls).innings;
    const last = balls.at(-1);

    expect(inn.runs).toBe(last.score.runs);
    expect(inn.wickets).toBe(last.score.wickets);
    expect(inn.batters.reduce((s, b) => s + b.runs, 0) + inn.extras).toBe(inn.runs);
    expect(inn.bowlers.reduce((s, b) => s + b.runs, 0)).toBe(inn.runs);
    expect(inn.bowlers.reduce((s, b) => s + b.wickets, 0)).toBe(inn.wickets);
    expect(inn.batters.filter((b) => b.status.startsWith('out'))).toHaveLength(inn.wickets);
    expect(inn.completed).toBe(true);
  });

  test('in the chase: target, runs needed and balls left are worked out by code', async () => {
    const balls = await bowlUntil((b) => b.innings === 2 && b.score.legalBalls === 6);
    const match = await Match.findById('demo').lean();
    const facts = buildFacts(match, 1, balls);
    const [first, second] = facts.innings;

    expect(second.target).toBe(first.runs + 1);
    expect(second.runsNeeded).toBe(first.runs + 1 - second.runs);
    expect(second.ballsLeft).toBe(114);
    expect(facts.now.batting).toBe(second.battingTeam);
  });
});

describe('POST /api/matches/:id/ask', () => {
  function ask(question, matchId = 'demo') {
    return request(app).post(`/api/matches/${matchId}/ask`).send({ question });
  }

  test.each([
    ['no question', undefined],
    ['empty question', '   '],
    ['too long', 'a'.repeat(301)],
  ])('400 for %s', async (_name, question) => {
    expect((await ask(question)).status).toBe(400);
  });

  test('404 for an unknown match', async () => {
    expect((await ask('score?', 'nope')).status).toBe(404);
  });

  test('without AI, common questions are answered from the data (public, no login)', async () => {
    const balls = await bowlUntil((b) => b.seq === 30);
    const res = await ask("What's the score?");

    expect(res.status).toBe(200);
    expect(res.body.refused).toBe(false);
    expect(res.body.answer).toContain(`${balls.at(-1).score.runs}/${balls.at(-1).score.wickets}`);
  });

  test('without AI, other questions are refused, never guessed', async () => {
    await bowlUntil((b) => b.seq === 5);
    const res = await ask('What will the weather be tomorrow?');
    expect(res.body).toEqual({ answer: REFUSAL, refused: true });
  });

  test('more than 10 questions a minute from one IP gets 429', async () => {
    for (let i = 0; i < 10; i += 1) await ask('score?');
    const res = await ask('score?');
    expect(res.status).toBe(429);
    expect(res.body.retryAfter).toBeGreaterThan(0);
  });
});

describe('askMatch with a (fake) AI', () => {
  beforeEach(async () => {
    await bowlUntil((b) => b.seq === 30);
  });

  test('an answer whose numbers are all in the facts is returned', async () => {
    let factsSeen;
    const fakeAi = async (task, { user }) => {
      factsSeen = user;
      const facts = JSON.parse(user.split('\n\nQuestion:')[0].replace('Facts: ', ''));
      const inn = facts.innings[0];
      return { answerable: true, answer: `${inn.battingTeam} are ${inn.runs}/${inn.wickets}.` };
    };
    const result = await askMatch('demo', { question: 'score?' }, 'ip1', { ask: fakeAi, enabled: AI_ON });

    expect(result.refused).toBe(false);
    expect(result.answer).toMatch(/\d+\/\d+/);
    expect(factsSeen).toContain('"topScorers"'); // the AI got the code-made facts
  });

  test('an answer with an invented number is dropped; the rules answer instead', async () => {
    const fakeAi = async () => ({ answerable: true, answer: 'The top scorer has 987 runs.' });
    const result = await askMatch('demo', { question: 'Who is the top scorer?' }, 'ip1', { ask: fakeAi, enabled: AI_ON });

    expect(result.answer).not.toContain('987');
    expect(result.answer).toMatch(/^Top scorer: /);
  });

  test('when the AI says the data cannot answer, the fan gets a refusal', async () => {
    const fakeAi = async () => ({ answerable: false });
    const result = await askMatch('demo', { question: 'Who will win the next match?' }, 'ip1', { ask: fakeAi, enabled: AI_ON });
    expect(result).toEqual({ answer: REFUSAL, refused: true });
  });

  test('when the AI is down, the rules answer', async () => {
    const fakeAi = async () => {
      throw new Error('timeout');
    };
    const result = await askMatch('demo', { question: 'run rate?' }, 'ip1', { ask: fakeAi, enabled: AI_ON });
    expect(result.answer).toMatch(/runs per over/);
  });
});

describe('AI commentary for an over', () => {
  test('every ball is saved with a template line straight away (no AI needed)', async () => {
    const balls = await bowlUntil((b) => b.seq === 3);
    for (const b of balls) expect(typeof b.commentary).toBe('string');
    expect((await Ball.findOne({ seq: 1 })).commentary).toBe(balls[0].commentary);
  });

  test('at the end of an over, AI lines replace the templates and are sent live', async () => {
    const balls = await bowlUntil(completesOver);
    const fakeAi = async () => ({ lines: balls.map((b) => ({ seq: b.seq, text: `AI line for ${b.batter}` })) });

    const messages = await aiCommentaryForOver(balls.at(-1), { ask: fakeAi, watched: WATCHED, enabled: AI_ON });

    expect(messages).toHaveLength(balls.length);
    expect(messages[0]).toEqual({ type: 'commentary', matchId: 'demo', seq: balls[0].seq, text: `AI line for ${balls[0].batter}`, source: 'ai' });
    expect((await Ball.findOne({ seq: balls[0].seq })).commentary).toBe(`AI line for ${balls[0].batter}`);
  });

  test('nobody watching: no AI call, templates stay', async () => {
    const balls = await bowlUntil(completesOver);
    let called = false;
    const fakeAi = async () => {
      called = true;
      return { lines: [] };
    };
    const messages = await aiCommentaryForOver(balls.at(-1), { ask: fakeAi, watched: async () => false, enabled: AI_ON });

    expect(messages).toEqual([]);
    expect(called).toBe(false);
  });

  test('AI down: templates stay, nothing breaks', async () => {
    const balls = await bowlUntil(completesOver);
    const fakeAi = async () => {
      throw new Error('429');
    };
    expect(await aiCommentaryForOver(balls.at(-1), { ask: fakeAi, watched: WATCHED, enabled: AI_ON })).toEqual([]);
    expect((await Ball.findOne({ seq: 1 })).commentary).toBe(balls[0].commentary);
  });
});

describe('innings summary (G2)', () => {
  test('without AI: a template summary with 3 highlights, saved and on the match page', async () => {
    const balls = await bowlUntil((b) => b.endOfInnings);
    const message = await inningsSummaryAfterBall(balls.at(-1), { enabled: () => false });

    expect(message).toMatchObject({ type: 'innings_summary', matchId: 'demo', matchNumber: 1, innings: 1, source: 'template' });
    expect(message.highlights).toHaveLength(3);
    expect(message.summary).toContain(`${balls.at(-1).score.runs}/${balls.at(-1).score.wickets}`);

    const page = await request(app).get('/api/matches/demo');
    expect(page.body.summaries).toHaveLength(1);
    expect(page.body.summaries[0].highlights).toEqual(message.highlights);
  });

  test('with AI: its summary is used when every number checks out', async () => {
    const balls = await bowlUntil((b) => b.endOfInnings);
    const { runs, wickets } = balls.at(-1).score;
    const fakeAi = async () => ({ summary: `A total of ${runs}/${wickets}.`, highlights: ['One', 'Two', 'Three'] });
    const message = await inningsSummaryAfterBall(balls.at(-1), { ask: fakeAi, watched: WATCHED, enabled: AI_ON });

    expect(message.source).toBe('ai');
    expect(message.summary).toBe(`A total of ${runs}/${wickets}.`);
  });

  test('with AI: an invented number means the template is used instead', async () => {
    const balls = await bowlUntil((b) => b.endOfInnings);
    const fakeAi = async () => ({ summary: 'A total of 999 runs.', highlights: ['One', 'Two', 'Three'] });
    const message = await inningsSummaryAfterBall(balls.at(-1), { ask: fakeAi, watched: WATCHED, enabled: AI_ON });

    expect(message.source).toBe('template');
    expect(message.summary).not.toContain('999');
  });

  test('running twice for the same innings keeps one summary', async () => {
    const balls = await bowlUntil((b) => b.endOfInnings);
    await inningsSummaryAfterBall(balls.at(-1), { enabled: () => false });
    await inningsSummaryAfterBall(balls.at(-1), { enabled: () => false });
    expect(await InningsSummary.countDocuments()).toBe(1);
  });
});
