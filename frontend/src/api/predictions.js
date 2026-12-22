// Predictions API. Dummy for now; later:
//   POST /api/matches/:id/predictions {innings, over, bucket}
//   GET  /api/matches/:id/leaderboard
import { fakeSubmitPrediction, fakeGetLeaderboard } from './fakeLive.js';

export function submitPrediction(matchId, user, body) {
  return fakeSubmitPrediction(user, body);
}

export function fetchLeaderboard() {
  return fakeGetLeaderboard();
}
