import { env } from '../../config/env.js';
import { HttpError } from '../../common/errors.js';
import { Match } from './match.model.js';
import { Ball } from './ball.model.js';
import { DEMO_MATCH } from './teams.js';
import { InningsSummary } from '../ai/inningsSummary.model.js';
import { applyBall, battingOrderFor, formatOvers, startInnings, toScoreboard } from './engine.js';

const RECENT_BALLS = 30; // balls sent with the match page
const KEEP_MATCHES = 10; // older matches' balls are deleted (Atlas free tier is 512 MB)
const HIDDEN_FIELDS = { _id: 0, __v: 0 };

// Creates the demo match once. $setOnInsert + upsert is a single atomic step,
// so two instances starting together still create only one.
export async function seedDemoMatch() {
  await Match.updateOne(
    { _id: DEMO_MATCH._id },
    { $setOnInsert: { ...DEMO_MATCH, simSpeedMs: env.ballIntervalMs } },
    { upsert: true },
  );
}

async function findMatch(id) {
  const match = await Match.findById(id).lean();
  if (!match) throw new HttpError(404, 'Match not found');
  return match;
}

// upToSeq (optional) ignores balls saved after that seq, so several reads
// in one request all see the match at the same moment.
function seqFilter(upToSeq) {
  return upToSeq === undefined ? {} : { seq: { $lte: upToSeq } };
}

function lastBall(matchId, upToSeq) {
  return Ball.findOne({ matchId, ...seqFilter(upToSeq) }, HIDDEN_FIELDS).sort({ seq: -1 }).lean();
}

// A fresh innings for a match in the loop. For the 2nd innings, firstInningsScore
// ({ runs, wickets, legalBalls }) sets the target.
export function newInnings(match, matchNumber, innings, firstInningsScore = null) {
  const [battingFirst, battingSecond] = battingOrderFor(match.teams, matchNumber);
  const common = { oversPerInnings: match.oversPerInnings };

  if (innings === 1) {
    return startInnings({ ...common, innings: 1, batting: battingFirst, bowling: battingSecond });
  }
  return startInnings({
    ...common,
    innings: 2,
    batting: battingSecond,
    bowling: battingFirst,
    target: firstInningsScore.runs + 1,
    firstInnings: { teamCode: battingFirst.code, ...firstInningsScore },
  });
}

// Works out where the match is from the balls in the database alone.
// Used when the simulator starts (or restarts after a crash) and for the match page.
export async function loadLiveState(match, upToSeq) {
  const last = await lastBall(match._id, upToSeq);

  if (!last) {
    return { lastSeq: 0, matchNumber: 1, state: newInnings(match, 1, 1) };
  }
  if (last.result) {
    // The last match is over: the next one starts.
    const matchNumber = last.matchNumber + 1;
    return { lastSeq: last.seq, matchNumber, state: newInnings(match, matchNumber, 1) };
  }
  if (last.endOfInnings) {
    // The 1st innings just ended: the chase starts.
    return { lastSeq: last.seq, matchNumber: last.matchNumber, state: newInnings(match, last.matchNumber, 2, last.score) };
  }

  // Middle of an innings: replay its balls through the same rules.
  let firstInningsScore = null;
  if (last.innings === 2) {
    const firstInningsLast = await Ball.findOne({ matchId: match._id, matchNumber: last.matchNumber, innings: 1 })
      .sort({ seq: -1 })
      .lean();
    firstInningsScore = firstInningsLast.score;
  }

  const balls = await Ball.find({
    matchId: match._id,
    matchNumber: last.matchNumber,
    innings: last.innings,
    ...seqFilter(upToSeq),
  })
    .sort({ seq: 1 })
    .lean();
  let state = newInnings(match, last.matchNumber, last.innings, firstInningsScore);
  for (const ball of balls) state = applyBall(state, ball);

  return { lastSeq: last.seq, matchNumber: last.matchNumber, state };
}

// Keeps only the last KEEP_MATCHES matches' balls. seq never resets, so replay is unaffected.
export function pruneOldMatches(matchId, currentMatchNumber) {
  return Ball.deleteMany({ matchId, matchNumber: { $lte: currentMatchNumber - KEEP_MATCHES } });
}

function toMatchSummary(match, last) {
  return {
    id: match._id,
    title: match.title,
    status: match.status,
    teams: match.teams.map(({ code, name }) => ({ code, name })),
    score: last
      ? {
          battingTeam: last.battingTeam,
          runs: last.score.runs,
          wickets: last.score.wickets,
          overs: formatOvers(last.score.legalBalls),
        }
      : null,
  };
}

// GET /api/matches
export async function listMatches() {
  const matches = await Match.find().lean();
  return Promise.all(matches.map(async (match) => toMatchSummary(match, await lastBall(match._id))));
}

// GET /api/matches/:id → match info, live scoreboard and the latest balls.
export async function getMatchDetail(id) {
  const match = await findMatch(id);
  // Read the latest balls first, then build the scoreboard only up to the newest of them.
  // Otherwise a ball saved between the two reads would make them disagree.
  const recent = await Ball.find({ matchId: id }, HIDDEN_FIELDS).sort({ seq: -1 }).limit(RECENT_BALLS).lean();
  const { matchNumber, state } = await loadLiveState(match, recent[0]?.seq ?? 0);

  return {
    match: toMatchSummary(match, recent[0]),
    matchNumber,
    scoreboard: toScoreboard(state),
    balls: recent.reverse(), // oldest first, like the live feed
    // G2 summaries of this match, newest first (made when an innings ends)
    summaries: await InningsSummary.find({ matchId: id, matchNumber }, { _id: 0, __v: 0, createdAt: 0 }).sort({ innings: -1 }).lean(),
  };
}

// GET /api/matches/:id/balls?since=<seq> → every ball after seq, in order.
export async function getBallsSince(id, sinceParam) {
  const since = sinceParam === undefined ? '0' : String(sinceParam);
  if (!/^\d+$/.test(since)) throw new HttpError(400, 'since must be a whole number, 0 or more');

  await findMatch(id);
  return Ball.find({ matchId: id, seq: { $gt: Number(since) } }, HIDDEN_FIELDS).sort({ seq: 1 }).lean();
}
