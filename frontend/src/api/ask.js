// Ask the match. Dummy for now; later: POST /api/matches/:id/ask {question} -> { answer }
import { fakeAsk } from './fakeLive.js';

export function askMatch(matchId, question) {
  return fakeAsk(question);
}
