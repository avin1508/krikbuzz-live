// Fan chat (M5): POST/GET /api/matches/:id/chat, rate limit (429), moderation (422), live push.
import http from 'node:http';
import request from 'supertest';
import { WebSocket } from 'ws';
import { createApp } from '../../src/app.js';
import { seedDemoMatch } from '../../src/modules/match/match.service.js';
import { ChatMessage } from '../../src/modules/chat/chat.model.js';
import { postMessage } from '../../src/modules/chat/chat.service.js';
import { resetRateLimitForTests } from '../../src/modules/chat/rateLimit.js';
import { attachWebSocket } from '../../src/modules/realtime/wsServer.js';
import { forgetLatestForTests } from '../../src/modules/realtime/hub.js';
import { connectTestDb, clearTestDb, disconnectTestDb } from '../setup/db.js';

const app = createApp();
let fan;

async function newFan(name) {
  const res = await request(app)
    .post('/api/auth/signup')
    .send({ email: `${name.toLowerCase()}@example.com`, password: 'password123', name });
  return { token: res.body.token, id: res.body.user.id, name };
}

function send(text, token = fan.token, matchId = 'demo') {
  const req = request(app).post(`/api/matches/${matchId}/chat`);
  if (token) req.set('Authorization', `Bearer ${token}`);
  return text === undefined ? req : req.send({ text });
}

beforeAll(connectTestDb);
beforeEach(async () => {
  await clearTestDb();
  await seedDemoMatch();
  resetRateLimitForTests();
  fan = await newFan('Asha');
});
afterAll(disconnectTestDb);

describe('POST /api/matches/:id/chat', () => {
  test('401 without a token', async () => {
    expect((await send('hello', null)).status).toBe(401);
  });

  test.each([
    ['no body', undefined],
    ['empty text', ''],
    ['only spaces', '    '],
    ['more than 280 characters', 'a'.repeat(281)],
    ['text that is not a string', 42],
  ])('400 for %s', async (_name, text) => {
    expect((await send(text)).status).toBe(400);
  });

  test('404 for an unknown match', async () => {
    expect((await send('hello', fan.token, 'nope')).status).toBe(404);
  });

  test('201 with the saved message (text trimmed)', async () => {
    const res = await send('  What a six!  ');

    expect(res.status).toBe(201);
    expect(res.body.message).toMatchObject({ userId: fan.id, name: 'Asha', text: 'What a six!' });
    expect(typeof res.body.message.id).toBe('string');
    expect(await ChatMessage.countDocuments()).toBe(1);
  });

  test('the 6th message within 10 seconds gets 429 with retryAfter', async () => {
    for (let i = 1; i <= 5; i += 1) expect((await send(`msg ${i}`)).status).toBe(201);
    const res = await send('msg 6');

    expect(res.status).toBe(429);
    expect(res.body.retryAfter).toBeGreaterThanOrEqual(1);
    expect(res.body.retryAfter).toBeLessThanOrEqual(10);
    expect(await ChatMessage.countDocuments()).toBe(5);
  });

  test('the limit is per fan', async () => {
    for (let i = 1; i <= 5; i += 1) await send(`msg ${i}`);
    const other = await newFan('Bilal');
    expect((await send('my turn', other.token)).status).toBe(201);
  });

  test('abusive words get 422 and are not saved or shown', async () => {
    const res = await send('umpire you idiot');
    expect(res.status).toBe(422);
    expect(await ChatMessage.countDocuments()).toBe(0);
  });

  test('blocked messages still count towards the rate limit', async () => {
    for (let i = 0; i < 5; i += 1) await send('you idiot');
    expect((await send('sorry, friendly now')).status).toBe(429);
  });

  test('the AI layer blocks what the word list misses (fake AI)', async () => {
    const aiSaysAbusive = async () => ({ blocked: true, by: 'ai' });
    await expect(
      postMessage('demo', { id: fan.id, name: 'Asha' }, { text: 'a polite-looking insult' }, { moderateFn: aiSaysAbusive }),
    ).rejects.toMatchObject({ status: 422 });
    expect(await ChatMessage.countDocuments()).toBe(0);
  });
});

describe('GET /api/matches/:id/chat', () => {
  test('public, latest messages oldest first', async () => {
    await send('first');
    await send('second');
    const res = await request(app).get('/api/matches/demo/chat');

    expect(res.status).toBe(200);
    expect(res.body.messages.map((m) => m.text)).toEqual(['first', 'second']);
  });

  test('only the last 50', async () => {
    const userId = fan.id;
    await ChatMessage.insertMany(
      Array.from({ length: 60 }, (_, i) => ({
        matchId: 'demo', userId, userName: 'Asha', text: `m${i}`, createdAt: new Date(Date.UTC(2026, 0, 1, 0, 0, i)),
      })),
    );
    const { messages } = (await request(app).get('/api/matches/demo/chat')).body;
    expect(messages).toHaveLength(50);
    expect(messages[0].text).toBe('m10');
    expect(messages.at(-1).text).toBe('m59');
  });

  test('404 for an unknown match', async () => {
    expect((await request(app).get('/api/matches/nope/chat')).status).toBe(404);
  });
});

describe('live chat over WebSocket', () => {
  test('a posted message reaches every connected fan; a blocked one reaches nobody', async () => {
    forgetLatestForTests();
    const server = http.createServer(app);
    const wss = attachWebSocket(server); // default: in-process events, like one instance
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
              if (ws.messages.at(-1).type === 'scoreboard') resolve(ws);
            });
          }),
      ),
    );

    await send('you idiot'); // blocked
    const posted = (await send('Come on MUM!')).body.message;
    await new Promise((r) => setTimeout(r, 200));

    for (const ws of fans) {
      const chats = ws.messages.filter((m) => m.type === 'chat');
      expect(chats).toEqual([{ type: 'chat', matchId: 'demo', message: posted }]);
      ws.close();
    }
    wss.close();
    await new Promise((resolve) => server.close(resolve));
  });
});
