import { Redis } from 'ioredis';
import { env } from '../config/env.js';

// Opens a Redis connection. ioredis reconnects on its own if Redis goes away,
// so a Redis restart does not crash the server; we just log it.
// We need two connections: one that only listens (subscribe mode can't run other
// commands) and one for everything else (publish, locks, rate limits).
export function createRedis(name) {
  const client = new Redis(env.redisUrl, {
    retryStrategy: (attempt) => Math.min(attempt * 200, 2000), // wait up to 2 s between retries
  });
  client.on('error', (err) => console.error(`Redis (${name}):`, err.message));
  return client;
}
