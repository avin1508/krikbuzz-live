// Ask the match: POST /api/matches/:id/ask { question } → { answer, refused }
// The server answers only from stored match data and refuses what the data can't answer.
import { request } from './http.js';

export function askMatch(matchId, question) {
  return request(`/matches/${matchId}/ask`, { method: 'POST', body: { question } });
}
