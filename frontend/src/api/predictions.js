// Predictions API.
//   POST /api/matches/:id/predictions { innings, over, bucket } → { prediction }
//   GET  /api/matches/:id/leaderboard → { leaderboard }
// Live updates (over_scored, leaderboard) arrive over the WebSocket.
import { request } from './http.js';

export function submitPrediction(matchId, body) {
  return request(`/matches/${matchId}/predictions`, { method: 'POST', body });
}

export function fetchLeaderboard(matchId) {
  return request(`/matches/${matchId}/leaderboard`);
}
