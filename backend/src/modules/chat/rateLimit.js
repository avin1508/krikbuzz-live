// "5 messages per 10 seconds" per fan, as a sliding window: at any moment, a fan has
// sent at most 5 messages in the last 10 seconds. (A fixed window would let 10 through
// around a window boundary: 5 at 0:09 and 5 more at 0:10.)
// With Redis the count is shared, so a fan can't get 5 per instance by switching servers.
export const CHAT_LIMIT = 5;
export const CHAT_WINDOW_MS = 10_000;

// Redis version: one sorted set per fan, score = time of each message.
// Lua runs as one step on the Redis server, so two messages at the same moment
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
const memory = new Map(); // userId → [times]
let check = async (userId, now) => {
  const times = (memory.get(userId) ?? []).filter((t) => t > now - CHAT_WINDOW_MS);
  memory.set(userId, times);
  if (times.length >= CHAT_LIMIT) return times[0] + CHAT_WINDOW_MS - now;
  times.push(now);
  return 0;
};

// server.js calls this at startup.
export function useRedisForRateLimit(redis) {
  check = async (userId, now) => {
    const member = `${now}-${Math.random()}`; // unique, so two messages in the same ms both count
    return Number(
      await redis.eval(SLIDING_WINDOW_SCRIPT, 1, `chat:rate:${userId}`, now, CHAT_WINDOW_MS, CHAT_LIMIT, member),
    );
  };
}

// Records one message. Returns 0 if allowed, otherwise milliseconds until the fan may send again.
export function takeChatSlot(userId, now = Date.now()) {
  return check(userId, now);
}

export function resetRateLimitForTests() {
  memory.clear();
}
