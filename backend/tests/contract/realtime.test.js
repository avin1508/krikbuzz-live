// Realtime tests with a real http server and real WebSocket clients.
import http from 'node:http';
import { jest } from '@jest/globals';
import { WebSocket } from 'ws';
import { createApp } from '../../src/app.js';
import { Ball } from '../../src/modules/match/ball.model.js';
import { seedDemoMatch } from '../../src/modules/match/match.service.js';
import { attachWebSocket } from '../../src/modules/realtime/wsServer.js';
import { joinMatch, broadcastBall, receiveBall, forgetLatestForTests } from '../../src/modules/realtime/hub.js';
import { createMatchBus } from '../../src/modules/realtime/pubsub.js';
import { matchEvents } from '../../src/modules/match/match.events.js';
import { Simulator } from '../../src/modules/simulator/simulator.js';
import { connectTestDb, clearTestDb, disconnectTestDb } from '../setup/db.js';

let server;
let wss;
let baseUrl;

function seededRandom(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

async function newSimulator() {
  const sim = new Simulator('demo', { random: seededRandom(7) });
  await sim.init();
  return sim;
}

async function bowl(sim, count) {
  const balls = [];
  for (let i = 0; i < count; i += 1) balls.push(await sim.bowlOne());
  return balls;
}

// Opens a real WebSocket and records every message it receives.
function connect(query) {
  const ws = new WebSocket(`${baseUrl}/ws?${query}`);
  ws.messages = [];
  ws.on('message', (data) => ws.messages.push(JSON.parse(data)));
  return new Promise((resolve, reject) => {
    ws.on('open', () => resolve(ws));
    ws.on('unexpected-response', (req, res) => reject(Object.assign(new Error('refused'), { status: res.statusCode })));
    ws.on('error', reject);
  });
}

// Waits until `check(messages)` is true (or fails after 3 s).
async function waitFor(ws, check) {
  const deadline = Date.now() + 3000;
  while (!check(ws.messages)) {
    if (Date.now() > deadline) throw new Error(`Timed out. Got: ${JSON.stringify(ws.messages.map((m) => [m.type, m.seq]))}`);
    await new Promise((r) => setTimeout(r, 10));
  }
}

const ballSeqs = (messages) => messages.filter((m) => m.type === 'ball').map((m) => m.seq);

beforeAll(async () => {
  await connectTestDb();
  await Ball.init();
  server = http.createServer(createApp());
  wss = attachWebSocket(server);
  await new Promise((resolve) => server.listen(0, resolve));
  baseUrl = `ws://localhost:${server.address().port}`;
});
beforeEach(async () => {
  await clearTestDb();
  forgetLatestForTests();
  await seedDemoMatch();
});
afterAll(async () => {
  for (const ws of wss.clients) ws.terminate();
  wss.close();
  await new Promise((resolve) => server.close(resolve));
  await disconnectTestDb();
});

describe('WS /ws?matchId=<id>&since=<seq>', () => {
  test('replays missed balls in order, then a scoreboard, then live balls', async () => {
    const sim = await newSimulator();
    const stored = await bowl(sim, 5);

    const ws = await connect('matchId=demo&since=2');
    await waitFor(ws, (m) => m.some((x) => x.type === 'scoreboard'));

    const [hello] = ws.messages;
    expect(hello).toMatchObject({ type: 'hello', since: 2, latestSeq: 5, missed: 3 });
    expect(ballSeqs(ws.messages)).toEqual([3, 4, 5]);
    expect(ws.messages.find((m) => m.type === 'scoreboard').scoreboard).toMatchObject(stored[4].score);

    // Now live: a new ball arrives as { type: "ball", seq } with the new scoreboard.
    await bowl(sim, 1);
    await waitFor(ws, (m) => ballSeqs(m).includes(6));
    const live = ws.messages.find((m) => m.seq === 6);
    expect(live.type).toBe('ball');
    expect(Number.isInteger(live.seq)).toBe(true);
    expect(live.scoreboard.legalBalls).toBe(live.score.legalBalls);
    ws.close();
  });

  test('a reconnecting client gets exactly the balls it missed', async () => {
    const sim = await newSimulator();
    await bowl(sim, 3);

    const first = await connect('matchId=demo&since=0');
    await waitFor(first, (m) => ballSeqs(m).length === 3);
    const lastSeen = ballSeqs(first.messages).at(-1);
    first.close();

    await bowl(sim, 4); // balls 4-7 happen while the fan is offline

    const again = await connect(`matchId=demo&since=${lastSeen}`);
    await waitFor(again, (m) => m.some((x) => x.type === 'scoreboard'));
    expect(ballSeqs(again.messages)).toEqual([4, 5, 6, 7]);
    again.close();
  });

  test('a fan a few balls behind is replayed from memory, without a database query', async () => {
    const sim = await newSimulator();
    await bowl(sim, 6); // these pass through the hub, so it remembers them
    const find = jest.spyOn(Ball, 'find');

    const ws = await connect('matchId=demo&since=3');
    await waitFor(ws, (m) => m.some((x) => x.type === 'scoreboard'));

    expect(ballSeqs(ws.messages)).toEqual([4, 5, 6]);
    expect(find).not.toHaveBeenCalled();
    find.mockRestore();
    ws.close();
  });

  test.each([
    ['wrong path', '/nope?matchId=demo&since=0', 404],
    ['unknown match', '/ws?matchId=nope&since=0', 404],
    ['since is not a number', '/ws?matchId=demo&since=abc', 400],
    ['missing matchId', '/ws?since=0', 400],
  ])('refuses %s with HTTP %i', async (label, path, status) => {
    const ws = new WebSocket(`${baseUrl}${path}`);
    const code = await new Promise((resolve) => {
      ws.on('unexpected-response', (req, res) => resolve(res.statusCode));
      ws.on('open', () => resolve('opened'));
    });
    expect(code).toBe(status);
  });

  test('50 clients all receive the same live ball within 1 second', async () => {
    const sim = await newSimulator();
    await bowl(sim, 1);
    const clients = await Promise.all(Array.from({ length: 50 }, () => connect('matchId=demo&since=1')));
    await Promise.all(clients.map((ws) => waitFor(ws, (m) => m.some((x) => x.type === 'scoreboard'))));

    const sentAt = Date.now();
    const [ball] = await bowl(sim, 1);
    await Promise.all(clients.map((ws) => waitFor(ws, (m) => ballSeqs(m).includes(ball.seq))));

    expect(Date.now() - sentAt).toBeLessThan(1000);
    for (const ws of clients) {
      expect(ballSeqs(ws.messages)).toEqual([2]);
      ws.close();
    }
  });
});

describe('replay race (hub)', () => {
  // A fake socket that just records what it is sent.
  function fakeSocket() {
    return {
      readyState: WebSocket.OPEN,
      bufferedAmount: 0,
      sent: [],
      send(json) {
        this.sent.push(JSON.parse(json));
      },
      on() {},
      close() {},
      terminate() {},
    };
  }

  test('live balls that arrive DURING replay are held back, de-duplicated, and sent after it in order', async () => {
    const sim = await newSimulator();
    const stored = await bowl(sim, 5);
    const ws = fakeSocket();

    // joinMatch is mid-replay (reading the database) when these live balls arrive:
    const joining = joinMatch(ws, 'demo', 2);
    broadcastBall('demo', stored[4], {}); // seq 5: also in the replay, must not be sent twice
    broadcastBall('demo', { ...stored[4], seq: 6 }, {}); // seq 6: newer, must come after the replay
    await joining;

    expect(ws.sent.map((m) => m.type)).toEqual(['hello', 'ball', 'ball', 'ball', 'scoreboard', 'ball']);
    expect(ballSeqs(ws.sent)).toEqual([3, 4, 5, 6]);
  });

  test('balls lost on the way (Redis blip) are filled in from the database, in order', async () => {
    const sim = await newSimulator();
    await bowl(sim, 2); // these reach the hub normally
    const ws = fakeSocket();
    await joinMatch(ws, 'demo', 2);

    // Balls 3-5 are saved but their messages never arrive (the listeners are muted).
    const listeners = matchEvents.listeners('ball');
    matchEvents.removeAllListeners('ball');
    const [, , , ball6] = await bowl(sim, 4);
    listeners.forEach((listener) => matchEvents.on('ball', listener));

    await receiveBall('demo', ball6, {}); // the next message that does arrive

    expect(ballSeqs(ws.sent)).toEqual([3, 4, 5, 6]);
  });

  test('a ball that arrives twice is sent once', async () => {
    const sim = await newSimulator();
    await bowl(sim, 1);
    const ws = fakeSocket();
    await joinMatch(ws, 'demo', 1);

    const listeners = matchEvents.listeners('ball');
    matchEvents.removeAllListeners('ball');
    const [ball2] = await bowl(sim, 1);
    listeners.forEach((listener) => matchEvents.on('ball', listener));

    await receiveBall('demo', ball2, {});
    await receiveBall('demo', ball2, {});

    expect(ballSeqs(ws.sent)).toEqual([2]);
  });
});

describe('Redis bus', () => {
  test('a published message reaches every subscriber, as the same object', async () => {
    const { EventEmitter } = await import('node:events');
    const redisServer = new EventEmitter(); // stands in for Redis: publish → every subscriber
    const publisher = { publish: async (channel, data) => redisServer.emit('message', channel, data) };
    const subscriber = () => {
      const sub = new EventEmitter();
      sub.psubscribe = async () => redisServer.on('message', (channel, data) => sub.emit('pmessage', 'match:*', channel, data));
      return sub;
    };

    const received = { a: [], b: [] };
    createMatchBus(publisher, subscriber()).subscribe((m) => received.a.push(m));
    createMatchBus(publisher, subscriber()).subscribe((m) => received.b.push(m));
    await new Promise((r) => setImmediate(r));

    const message = { type: 'ball', ball: { matchId: 'demo', seq: 9 }, scoreboard: { runs: 1 } };
    await createMatchBus(publisher, subscriber()).publish('demo', message);

    expect(received.a).toEqual([message]);
    expect(received.b).toEqual([message]);
  });
});
