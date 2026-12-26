// Matches API: GET /api/matches and GET /api/matches/:id.
import { request } from './http.js';

export function fetchMatches() {
  return request('/matches'); // { matches: [...] }
}

// { match, matchNumber, scoreboard, balls, summaries }. A 404 throws with err.status = 404.
export function fetchMatch(id) {
  return request(`/matches/${encodeURIComponent(id)}`);
}
