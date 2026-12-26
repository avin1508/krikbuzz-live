// Rooms of connected fans per match, live fan-out, and the reconnect replay.
// Socket.IO comparison: rooms.get(id).add(client) is socket.join(id), and
// broadcastBall() is io.to(id).emit('ball', ...). Here we write them ourselves.
import { WebSocket } from 'ws';
import { Ball } from '../match/ball.model.js';
import { Match } from '../match/match.model.js';
import { loadLiveState } from '../match/match.service.js';
import { toScoreboard } from '../match/engine.js';

const rooms = new Map(); // matchId → Set of clients
// The newest ball's seq and scoreboard per match, updated on every live ball.
// A fan who is already up to date then joins without any database query,
// which matters when many fans connect (or reconnect) at the same moment.
const latest = new Map(); // matchId → { seq, scoreboard }
// The last few hundred balls per match, in order. A fan who is only a little behind
// (a short network drop) is replayed from here, so a crowd reconnecting together
// after a blip doesn't all hit the database. Older gaps still come from the database.
const recent = new Map(); // matchId → [ball, ball, ...]
const RECENT_LIMIT = 300; // about one whole match
const HIDDEN_FIELDS = { _id: 0, __v: 0 };
// A fan whose phone can't keep up gets disconnected instead of slowing everyone.
// They reconnect with their last seq and get the missed balls by replay.
const MAX_BUFFERED_BYTES = 1_000_000;

function roomOf(matchId) {
  if (!rooms.has(matchId)) rooms.set(matchId, new Set());
  return rooms.get(matchId);
}

function sendJson(client, message) {
  if (client.ws.readyState === WebSocket.OPEN) client.ws.send(JSON.stringify(message));
}

// Sends one ball to one fan, at most once and only in increasing seq order.
function deliverBall(client, seq, json) {
  if (seq <= client.lastSent) return; // already sent (replay and live overlapped)
  if (client.ws.readyState !== WebSocket.OPEN) return;
  if (client.ws.bufferedAmount > MAX_BUFFERED_BYTES) {
    client.ws.terminate();
    return;
  }
  client.ws.send(json);
  client.lastSent = seq;
}

// Every ball after `since`, in order: nothing if the fan is up to date, from memory if
// the gap is recent, otherwise from the database (the source of truth).
async function missedBalls(matchId, since) {
  const known = latest.get(matchId);
  if (known && since >= known.seq) return [];

  const inMemory = recent.get(matchId) ?? [];
  if (inMemory.length && inMemory[0].seq <= since + 1) return inMemory.filter((ball) => ball.seq > since);

  return Ball.find({ matchId, seq: { $gt: since } }, HIDDEN_FIELDS).sort({ seq: 1 }).lean();
}

// A fan connects with ?since=<seq>. The order of these steps is what makes replay safe:
//   1. join the room first, while "replaying": live balls go to a buffer, not the fan
//   2. send every ball after `since`, in order
//   3. send a scoreboard as of the last replayed ball
//   4. send buffered live balls newer than what was replayed, then go live
// Because we subscribe BEFORE looking up the missed balls, no ball can fall in the gap.
export async function joinMatch(ws, matchId, since) {
  const client = { ws, matchId, replaying: true, buffer: [], lastSent: since };
  const room = roomOf(matchId);
  room.add(client); // step 1
  ws.on('close', () => {
    room.delete(client);
    if (room.size === 0) rooms.delete(matchId);
  });

  try {
    const missed = await missedBalls(matchId, since);
    const latestSeq = missed.length ? missed.at(-1).seq : since;
    sendJson(client, { type: 'hello', matchId, since, latestSeq, missed: missed.length });

    for (const ball of missed) deliverBall(client, ball.seq, JSON.stringify({ type: 'ball', ...ball })); // step 2

    sendJson(client, { type: 'scoreboard', seq: client.lastSent, scoreboard: await scoreboardAt(matchId, client.lastSent) }); // step 3

    for (const { seq, json } of client.buffer) deliverBall(client, seq, json); // step 4
    client.buffer = [];
    client.replaying = false;
  } catch (err) {
    console.error('Replay failed:', err.message);
    ws.close(1011, 'Replay failed, please reconnect'); // the client reconnects and tries again
  }
}

// The scoreboard as of `seq`: from memory if it is the newest ball, otherwise rebuilt from the database.
async function scoreboardAt(matchId, seq) {
  const known = latest.get(matchId);
  if (known && known.seq === seq && known.scoreboard) return known.scoreboard;

  const match = await Match.findById(matchId).lean();
  const { state } = await loadLiveState(match, seq);
  return toScoreboard(state);
}

// Entry point for every live ball arriving from Redis (or the local event bus).
// Redis pub/sub is fire-and-forget: if this instance's connection blipped, some balls
// never arrived. seq tells us: if 41 is followed by 44, we load 42 and 43 from the
// database and send them first. Balls are handled one at a time per match (a promise
// chain), so a slow database read can't let a later ball overtake an earlier one.
const queues = new Map(); // matchId → promise of the ball being handled

export function receiveBall(matchId, ball, scoreboard) {
  const previous = queues.get(matchId) ?? Promise.resolve();
  const current = previous
    .then(() => handleBall(matchId, ball, scoreboard))
    .catch((err) => console.error('Delivering ball failed:', err.message));
  queues.set(matchId, current);
  return current;
}

async function handleBall(matchId, ball, scoreboard) {
  const known = latest.get(matchId);
  if (known && ball.seq <= known.seq) return; // duplicate or old

  if (known && ball.seq > known.seq + 1) {
    const missing = await Ball.find({ matchId, seq: { $gt: known.seq, $lt: ball.seq } }, HIDDEN_FIELDS)
      .sort({ seq: 1 })
      .lean();
    for (const lost of missing) broadcastBall(matchId, lost, null);
  }
  broadcastBall(matchId, ball, scoreboard);
}

// Sends a ball to every fan in the room. The JSON is built once and reused for every fan.
export function broadcastBall(matchId, ball, scoreboard) {
  latest.set(matchId, { seq: ball.seq, scoreboard });
  if (!recent.has(matchId)) recent.set(matchId, []);
  const recentBalls = recent.get(matchId);
  recentBalls.push(ball);
  if (recentBalls.length > RECENT_LIMIT) recentBalls.shift();

  const room = rooms.get(matchId);
  if (!room) return;

  const json = JSON.stringify({ type: 'ball', ...ball, scoreboard });
  for (const client of room) {
    if (client.replaying) client.buffer.push({ seq: ball.seq, json });
    else deliverBall(client, ball.seq, json);
  }
}

// Messages that are not balls (over_scored, leaderboard...): no seq, no replay,
// just sent once to every fan in the room. A fan who misses one gets fresh data
// from the REST API when the page loads.
export function broadcastMessage(matchId, message) {
  const room = rooms.get(matchId);
  if (!room) return;
  const json = JSON.stringify(message);
  for (const client of room) {
    if (client.ws.readyState === WebSocket.OPEN) client.ws.send(json);
  }
}

// AI commentary replaced a ball's template line: update the copy kept in memory,
// so a fan replayed from memory gets the new line too.
export function updateCommentary(matchId, seq, text) {
  const ball = recent.get(matchId)?.find((b) => b.seq === seq);
  if (ball) ball.commentary = text;
}

// Match ids that have at least one fan on this instance.
export function matchesWithFans() {
  return [...rooms.keys()];
}

export function connectedFans(matchId) {
  return rooms.get(matchId)?.size ?? 0;
}

// Tests empty the database between cases (so seq restarts at 1); this clears the matching memory.
export function forgetLatestForTests() {
  latest.clear();
  recent.clear();
}
