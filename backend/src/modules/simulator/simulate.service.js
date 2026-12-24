// POST /api/matches/:id/simulate (admin only). Body: { action, intervalMs? }
//   status → current simulator settings (read only)
//   speed  → change the time between balls (saved in the database, so a new leader keeps it)
//   next   → bowl one ball right now
// There is deliberately no "pause": the admin login is public for testers,
// and the demo match must never stop.
import { HttpError } from '../../common/errors.js';
import { Match } from '../match/match.model.js';
import { Ball } from '../match/ball.model.js';
import { connectedFans } from '../realtime/hub.js';
import { sendCommand } from './control.js';

export const MIN_INTERVAL_MS = 1000;
export const MAX_INTERVAL_MS = 3000; // requirement: at least one ball every 3 seconds

async function simulatorStatus(match) {
  const last = await Ball.findOne({ matchId: match._id }).sort({ seq: -1 }).lean();
  return {
    intervalMs: match.simSpeedMs,
    lastSeq: last?.seq ?? 0,
    connections: connectedFans(match._id), // fans on this instance
  };
}

export async function simulate(matchId, body) {
  const match = await Match.findById(matchId).lean();
  if (!match) throw new HttpError(404, 'Match not found');

  const { action, intervalMs } = body ?? {};

  if (action === 'speed') {
    const valid = Number.isInteger(intervalMs) && intervalMs >= MIN_INTERVAL_MS && intervalMs <= MAX_INTERVAL_MS;
    if (!valid) {
      throw new HttpError(400, `intervalMs must be a whole number from ${MIN_INTERVAL_MS} to ${MAX_INTERVAL_MS}`);
    }
    await Match.updateOne({ _id: matchId }, { simSpeedMs: intervalMs });
    match.simSpeedMs = intervalMs;
    await sendCommand({ matchId, action, intervalMs });
  } else if (action === 'next') {
    await sendCommand({ matchId, action });
  } else if (action !== 'status') {
    throw new HttpError(400, 'action must be status, speed or next');
  }

  return { action, simulator: await simulatorStatus(match) };
}
