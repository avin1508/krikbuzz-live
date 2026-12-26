// Is anyone watching a match right now? AI commentary and summaries only spend the
// small free AI quota when the answer is yes. Each instance knows only its own fans,
// so with Redis every instance that has fans keeps a short-lived key alive, and the
// leader (which runs the simulator) checks the key.
import { connectedFans } from '../realtime/hub.js';

export const WATCH_TTL_MS = 60_000;

// Without Redis (tests, one process): this instance's own fans.
let mark = async () => {};
let check = async (matchId) => connectedFans(matchId) > 0;

export function useRedisForWatchers(redis) {
  mark = (matchId) => redis.set(`watchers:${matchId}`, '1', 'PX', WATCH_TTL_MS);
  check = async (matchId) => (await redis.exists(`watchers:${matchId}`)) === 1;
}

export function markWatched(matchId) {
  return mark(matchId);
}

export function isWatched(matchId) {
  return check(matchId);
}
