import { FakeSocket } from './fakeLive.js';

// Opens the live stream for a match, asking for every ball after `since`.
// UI phase: FakeSocket. Backend phase: `new WebSocket(...)` with the same URL.
export function openMatchSocket(matchId, since) {
  const url = `/ws?matchId=${encodeURIComponent(matchId)}&since=${since}`;
  return new FakeSocket(url);
}
