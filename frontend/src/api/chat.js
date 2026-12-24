// Chat API.
//   GET  /api/matches/:id/chat → { messages } (latest 50, oldest first)
//   POST /api/matches/:id/chat { text } → { message }; 429 when too fast, 422 when blocked by moderation
// Other fans' messages arrive over the WebSocket as { type: 'chat', message }.
import { request } from './http.js';

export function fetchChat(matchId) {
  return request(`/matches/${matchId}/chat`);
}

export function postChat(matchId, text) {
  return request(`/matches/${matchId}/chat`, { method: 'POST', body: { text } });
}
