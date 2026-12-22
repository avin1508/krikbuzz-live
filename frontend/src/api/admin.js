// Simulator controls. Dummy for now; later: POST /api/matches/:id/simulate (admin only).
import { fakeSimulate } from './fakeLive.js';

export function simulate(matchId, user, body) {
  return fakeSimulate(user, body);
}
