import { CHAT_RULE, resetRateLimitForTests, takeSlot } from '../../src/modules/chat/rateLimit.js';

beforeEach(resetRateLimitForTests);
const chat = (key, now) => takeSlot(key, CHAT_RULE, now);

test('5 messages in 10 seconds are allowed, the 6th is not', async () => {
  for (let i = 0; i < 5; i += 1) expect(await chat('u1', 1000 + i)).toBe(0);
  expect(await chat('u1', 1005)).toBe(CHAT_RULE.windowMs - 5); // wait until the 1st is 10 s old
});

test('sliding window: a slot frees up exactly 10 s after the oldest message', async () => {
  for (let i = 0; i < 5; i += 1) await chat('u1', i * 1000); // at 0, 1, 2, 3, 4 s
  expect(await chat('u1', 9999)).toBeGreaterThan(0);
  expect(await chat('u1', 10_001)).toBe(0); // the one at 0 s has left the window
  expect(await chat('u1', 10_002)).toBeGreaterThan(0); // still 5 in the last 10 s
});

test('no burst of 10 around a window boundary (a fixed window would allow it)', async () => {
  let allowed = 0;
  for (let t = 9000; t < 11_000; t += 200) if ((await chat('u1', t)) === 0) allowed += 1;
  expect(allowed).toBe(5);
});

test('each key has its own limit', async () => {
  for (let i = 0; i < 5; i += 1) await chat('u1', 1000);
  expect(await chat('u2', 1000)).toBe(0);
});

test('other rules use their own numbers', async () => {
  const rule = { limit: 2, windowMs: 60_000 };
  expect(await takeSlot('ask:1.2.3.4', rule, 0)).toBe(0);
  expect(await takeSlot('ask:1.2.3.4', rule, 1)).toBe(0);
  expect(await takeSlot('ask:1.2.3.4', rule, 2)).toBe(59_998);
});
