// Unit tests for the simulator leader lock, with a small fake Redis (keys expire like the real one).
import { jest } from '@jest/globals';
import {
  CHECK_EVERY_MS,
  LOCK_TTL_MS,
  RENEW_SCRIPT,
  startLeaderElection,
} from '../../src/modules/simulator/leader.js';

const KEY = 'sim:leader:demo';

// The part of Redis the lock uses: SET NX PX and our two small scripts.
function fakeRedisServer() {
  const keys = new Map(); // key → { value, expiresAt }
  const read = (key) => {
    const entry = keys.get(key);
    if (!entry || entry.expiresAt <= Date.now()) return null;
    return entry.value;
  };
  return {
    read,
    async set(key, value, px, ttl, nx) {
      if (nx === 'NX' && read(key) !== null) return null;
      keys.set(key, { value, expiresAt: Date.now() + ttl });
      return 'OK';
    },
    async eval(script, keyCount, key, owner, ttl) {
      if (read(key) !== owner) return 0;
      if (script === RENEW_SCRIPT) keys.get(key).expiresAt = Date.now() + Number(ttl);
      else keys.delete(key);
      return 1;
    },
  };
}

// One instance's connection to the shared server. `down = true` makes every call fail.
function connection(server) {
  const conn = { down: false };
  conn.set = (...args) => (conn.down ? Promise.reject(new Error('Redis down')) : server.set(...args));
  conn.eval = (...args) => (conn.down ? Promise.reject(new Error('Redis down')) : server.eval(...args));
  return conn;
}

function instance(server, id) {
  const events = [];
  const redis = connection(server);
  const election = startLeaderElection({
    redis,
    key: KEY,
    instanceId: id,
    onElected: async () => events.push('elected'),
    onDemoted: () => events.push('demoted'),
  });
  return { id, redis, election, events };
}

const settle = () => jest.advanceTimersByTimeAsync(0);
const wait = (ms) => jest.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  jest.useFakeTimers();
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  jest.clearAllTimers();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

test('only one of two instances becomes leader', async () => {
  const server = fakeRedisServer();
  const a = instance(server, 'A');
  await settle();
  const b = instance(server, 'B');
  await wait(CHECK_EVERY_MS * 5);

  expect(a.election.isLeader()).toBe(true);
  expect(b.election.isLeader()).toBe(false);
  expect(a.events).toEqual(['elected']);
  expect(b.events).toEqual([]);
  expect(server.read(KEY)).toBe('A');
});

test('the leader keeps the lock alive by renewing it, well past the expiry time', async () => {
  const server = fakeRedisServer();
  const a = instance(server, 'A');
  await wait(LOCK_TTL_MS * 3);

  expect(a.election.isLeader()).toBe(true);
  expect(server.read(KEY)).toBe('A');
});

test('a clean shutdown hands over at once (no waiting for the expiry)', async () => {
  const server = fakeRedisServer();
  const a = instance(server, 'A');
  await settle();
  const b = instance(server, 'B');
  await settle();

  await a.election.stop();
  await wait(CHECK_EVERY_MS);

  expect(a.events).toEqual(['elected', 'demoted']);
  expect(b.election.isLeader()).toBe(true);
});

test('if the leader goes silent, the lock expires and the other instance takes over; the old leader then steps down', async () => {
  const server = fakeRedisServer();
  const a = instance(server, 'A');
  await settle();
  const b = instance(server, 'B');
  await settle();

  a.redis.down = true; // A can't reach Redis any more (like a crash or a network split)
  await wait(LOCK_TTL_MS + CHECK_EVERY_MS);
  expect(b.election.isLeader()).toBe(true);

  a.redis.down = false; // A comes back, still thinking it leads...
  await wait(CHECK_EVERY_MS);
  expect(a.election.isLeader()).toBe(false); // ...its renew fails because the lock is B's
  expect(a.events).toEqual(['elected', 'demoted']);
  expect(server.read(KEY)).toBe('B');
});
