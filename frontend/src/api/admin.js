// Simulator controls: POST /api/matches/:id/simulate (admin only, 403 otherwise).
// body: { action: 'status' } | { action: 'speed', intervalMs } | { action: 'next' }
import { request } from './http.js';

export function simulate(matchId, body) {
  return request(`/matches/${matchId}/simulate`, { method: 'POST', body });
}
