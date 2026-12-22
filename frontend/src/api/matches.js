// Matches API. Dummy for now; later these call GET /api/matches and GET /api/matches/:id.
import { DUMMY_MATCHES, DUMMY_MATCH_DETAIL } from '../data/dummy.js';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function fetchMatches() {
  await wait(700);
  return { matches: DUMMY_MATCHES };
}

export async function fetchMatch(id) {
  await wait(700);
  if (id !== DUMMY_MATCH_DETAIL.match.id) {
    const err = new Error('Match not found.');
    err.status = 404;
    throw err;
  }
  return structuredClone(DUMMY_MATCH_DETAIL);
}
