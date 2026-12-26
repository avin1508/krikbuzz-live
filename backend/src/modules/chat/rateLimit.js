// Sliding-window rate limit: at any moment, at most `limit` actions in the last `windowMs`.
// (A fixed window would let 2x through around a window boundary: 5 at 0:09 and 5 more at 0:10.)
// With Redis the count is shared, so nobody gets a fresh limit by landing on another instance.
export const CHAT_RULE = { limit: 5, windowMs: 10_000 }; // M5: 5 messages per 10 seconds per fan
export const ASK_RULE = { limit: 10, windowMs: 60_000 }; // protects the small free AI quota

// Redis version: one sorted set per key, score = time of each action.
// Lua runs as one step on the Redis server, so two requests at the same moment
// can't both see "4 used" and both get in.
const SLIDING_WINDOW_SCRIPT = `
redis.call('ZREMRANGEBYSCORE', KEYS[1], 0, ARGV[1] - ARGV[2])
if redis.call('ZCARD', KEYS[1]) >= tonumber(ARGV[3]) then
  local oldest = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')
  return math.max(1, tonumber(oldest[2]) + ARGV[2] - ARGV[1])
end
redis.call('ZADD', KEYS[1], ARGV[1], ARGV[4])
redis.call('PEXPIRE', KEYS[1], ARGV[2])
return 0`;

// Without Redis (tests, single process): the same rule in memory.
const memory = new Map(); // key → [times]
let check = async (key, { limit, windowMs }, now) => {
  const times = (memory.get(key) ?? []).filter((t) => t > now - windowMs);
  memory.set(key, times);
  if (times.length >= limit) return times[0] + windowMs - now;
  times.push(now);
  return 0;
};

// server.js calls this at startup.
export function useRedisForRateLimit(redis) {
  check = async (key, { limit, windowMs }, now) => {
    const member = `${now}-${Math.random()}`; // unique, so two actions in the same ms both count
    return Number(await redis.eval(SLIDING_WINDOW_SCRIPT, 1, `rate:${key}`, now, windowMs, limit, member));
  };
}

// Records one action for `key` (e.g. "chat:<userId>").
// Returns 0 if allowed, otherwise milliseconds until the next one is allowed.
export function takeSlot(key, rule, now = Date.now()) {
  return check(key, rule, now);
}

export function resetRateLimitForTests() {
  memory.clear();
}
