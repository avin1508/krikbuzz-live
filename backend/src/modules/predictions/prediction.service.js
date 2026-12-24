// Predictions (M4): fans guess the runs bucket of the next over, the server locks it
// when the over starts, scores it when the over ends, and keeps a live leaderboard.
import { HttpError } from '../../common/errors.js';
import { Match } from '../match/match.model.js';
import { Ball } from '../match/ball.model.js';
import { Prediction } from './prediction.model.js';
import { BUCKETS, bucketOf, completesOver, openOver, pointsFor } from './prediction.rules.js';

const LEADERBOARD_SIZE = 50;
const MAX_OVER = 19; // 20 overs, 0-based

function overLabel({ innings, over }) {
  return `Over ${over + 1} of innings ${innings}`;
}

// POST /api/matches/:id/predictions { innings, over, bucket }
export async function makePrediction(matchId, user, body) {
  const { innings, over, bucket } = body ?? {};
  if (innings !== 1 && innings !== 2) throw new HttpError(400, 'innings must be 1 or 2');
  if (!Number.isInteger(over) || over < 0 || over > MAX_OVER) throw new HttpError(400, `over must be 0 to ${MAX_OVER}`);
  if (!BUCKETS.includes(bucket)) throw new HttpError(400, `bucket must be one of ${BUCKETS.join(', ')}`);

  if (!(await Match.exists({ _id: matchId }))) throw new HttpError(404, 'Match not found');

  // The server decides which over is open, from the latest stored ball.
  // The client only says which over it means; anything else is refused.
  const lastBall = await Ball.findOne({ matchId }).sort({ seq: -1 }).lean();
  const open = openOver(lastBall);
  if (innings !== open.innings || over !== open.over) {
    throw new HttpError(409, `Predictions are closed for that over. Open now: ${overLabel(open)}`, { open });
  }

  try {
    const saved = await Prediction.create({
      matchId,
      userId: user.id,
      userName: user.name,
      matchNumber: open.matchNumber,
      innings,
      over,
      bucket,
    });
    return { matchNumber: saved.matchNumber, innings: saved.innings, over: saved.over, bucket: saved.bucket };
  } catch (err) {
    if (err.code === 11000) throw new HttpError(409, `You already predicted ${overLabel(open)}`);
    throw err;
  }
}

// GET /api/matches/:id/leaderboard → total points per fan over every over of this match id.
// Ties share a rank: 1, 2, 2, 4.
export async function getLeaderboard(matchId) {
  if (!(await Match.exists({ _id: matchId }))) throw new HttpError(404, 'Match not found');

  const rows = await Prediction.aggregate([
    { $match: { matchId } },
    {
      $group: {
        _id: '$userId',
        name: { $last: '$userName' },
        points: { $sum: '$points' }, // unscored (null) counts as 0
        predictions: { $sum: 1 },
      },
    },
    { $sort: { points: -1, name: 1 } },
    { $limit: LEADERBOARD_SIZE },
  ]);

  let rank = 0;
  return rows.map((row, i) => {
    if (i === 0 || row.points !== rows[i - 1].points) rank = i + 1;
    return { rank, userId: String(row._id), name: row.name, points: row.points, predictions: row.predictions };
  });
}

// Scores every unscored prediction up to and including the over this ball finished.
// "Up to" (not only this over) means that if a leader crashed before scoring an over,
// the next finished over scores it too. Safe to run twice: only points: null is updated.
// Returns the overs it scored, e.g. [{ matchNumber, innings, over, runs, bucket }].
export async function scoreFinishedOvers(matchId, ball) {
  const { matchNumber, innings, over } = ball;
  const upToThisOver = {
    $or: [
      { matchNumber: { $lt: matchNumber } },
      { matchNumber, innings: { $lt: innings } },
      { matchNumber, innings, over: { $lte: over } },
    ],
  };
  const pending = await Prediction.aggregate([
    { $match: { matchId, points: null, ...upToThisOver } },
    { $group: { _id: { matchNumber: '$matchNumber', innings: '$innings', over: '$over' } } },
  ]);

  const scored = [];
  for (const { _id: target } of pending) {
    const balls = await Ball.find({ matchId, ...target }, { runs: 1, extras: 1 }).lean();
    // An over that was never bowled (the innings ended before it) scores 0 for everyone.
    const runs = balls.reduce((sum, b) => sum + b.runs + (b.extras?.runs ?? 0), 0);

    for (const bucket of BUCKETS) {
      const points = balls.length ? pointsFor(bucket, runs) : 0;
      await Prediction.updateMany({ matchId, ...target, bucket, points: null }, { $set: { points } });
    }
    scored.push({ ...target, runs, bucket: bucketOf(runs) });
  }
  return scored;
}

// Runs on the leader after every saved ball. When an over ends, it scores it and
// returns the live messages for fans: one "over_scored" per over, then the new leaderboard.
export async function messagesAfterBall(ball) {
  if (!completesOver(ball)) return [];
  const scored = await scoreFinishedOvers(ball.matchId, ball);
  if (!scored.length) return []; // nobody predicted: nothing changed
  const messages = scored.map((s) => ({ type: 'over_scored', matchId: ball.matchId, ...s }));
  messages.push({ type: 'leaderboard', matchId: ball.matchId, leaderboard: await getLeaderboard(ball.matchId) });
  return messages;
}
