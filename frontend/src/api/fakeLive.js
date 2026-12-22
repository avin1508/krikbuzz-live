// FAKE live server, for the UI-only phase. Deleted when the real backend exists.
//
// It behaves like the real WebSocket hub will:
//  - a new ball every 3 s with an increasing `seq` (plus a scoreboard snapshot)
//  - commentary arrives later as its own message, so it never delays the ball
//  - a reconnecting socket sends `since` and gets every missed ball, in order, before live ones
import { DUMMY_MATCH_DETAIL, DUMMY_SIM_SEED, DUMMY_TEAMS, DUMMY_LEADERBOARD, DUMMY_CHAT } from '../data/dummy.js';
import { formatOvers, BUCKETS, bucketOf, predictionPoints, openOverFor, overKey } from '../utils/cricket.js';

const BALL_INTERVAL_MS = 3000;
const COMMENTARY_DELAY_MS = 1200;
const SUMMARY_DELAY_MS = 2500;
const HISTORY_LIMIT = 500;

// Rough T20 outcome weights (out of 100).
const OUTCOMES = [['0', 33], ['1', 30], ['2', 8], ['3', 1], ['4', 11], ['6', 5], ['W', 5], ['wd', 4], ['nb', 3]];

function pick(list) {
  let r = Math.random() * list.reduce((sum, [, w]) => sum + w, 0);
  for (const [value, weight] of list) {
    r -= weight;
    if (r < 0) return value;
  }
  return list[0][0];
}

// ---------------------------------------------------------------------------
// Simulated match state
// ---------------------------------------------------------------------------

const sim = createSimFromDummy();

function createSimFromDummy() {
  const sb = structuredClone(DUMMY_MATCH_DETAIL.scoreboard);
  return {
    matchNumber: 1,
    sb,
    allBatters: [...structuredClone(DUMMY_SIM_SEED.outBatters).map((b) => ({ ...b, out: true })), ...sb.batters],
    yetToBat: [...DUMMY_SIM_SEED.yetToBat],
    bowlers: structuredClone(DUMMY_SIM_SEED.bowlers),
    pendingSwitch: null, // what to start after an innings ends
  };
}

function startInnings({ battingCode, innings, target, firstInnings }) {
  const batting = DUMMY_TEAMS[battingCode];
  const bowling = DUMMY_TEAMS[battingCode === 'MUM' ? 'CHE' : 'MUM'];
  const opener = (name, onStrike) => ({ name, runs: 0, balls: 0, fours: 0, sixes: 0, onStrike });
  const batters = [opener(batting.players[0], true), opener(batting.players[1], false)];

  sim.allBatters = [...batters];
  sim.yetToBat = batting.players.slice(2);
  sim.bowlers = bowling.players.slice(-5).map((name) => ({ name, legalBalls: 0, runs: 0, wickets: 0 }));
  sim.sb = {
    innings,
    oversPerInnings: 20,
    battingTeam: { code: batting.code, name: batting.name },
    bowlingTeam: { code: bowling.code, name: bowling.name },
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    extras: 0,
    target,
    firstInnings,
    batters,
    bowler: null,
  };
}

function nextBall() {
  if (sim.pendingSwitch) {
    if (sim.pendingSwitch.innings === 1) sim.matchNumber += 1; // next match in the loop
    startInnings(sim.pendingSwitch);
    sim.pendingSwitch = null;
  }
  const sb = sim.sb;
  const over = Math.floor(sb.legalBalls / 6);
  const bowler = sim.bowlers[over % sim.bowlers.length];
  const striker = sb.batters.find((b) => b.onStrike);
  const nonStriker = sb.batters.find((b) => !b.onStrike);

  const ball = {
    matchNumber: sim.matchNumber,
    innings: sb.innings,
    over,
    batter: striker.name,
    nonStriker: nonStriker.name,
    bowler: bowler.name,
    runs: 0,
    extras: null,
    legal: true,
    wicket: null,
  };

  const outcome = pick(OUTCOMES);
  if (outcome === 'wd') {
    ball.legal = false;
    ball.extras = { type: 'wide', runs: 1 };
  } else if (outcome === 'nb') {
    ball.legal = false;
    ball.extras = { type: 'noball', runs: 1 };
    ball.runs = Number(pick([['0', 50], ['1', 30], ['4', 20]]));
  } else if (outcome === 'W') {
    const kind = pick([['caught', 55], ['bowled', 30], ['lbw', 15]]);
    ball.wicket = { kind, playerOut: striker.name };
  } else {
    ball.runs = Number(outcome);
  }

  // --- update the scoreboard ---
  const total = ball.runs + (ball.extras?.runs || 0);
  sb.runs += total;
  sb.extras += ball.extras?.runs || 0;
  if (ball.legal) sb.legalBalls += 1;

  bowler.runs += total;
  if (ball.legal) bowler.legalBalls += 1;

  if (ball.extras?.type !== 'wide') {
    striker.balls += 1;
    striker.runs += ball.runs;
    if (ball.runs === 4) striker.fours += 1;
    if (ball.runs === 6) striker.sixes += 1;
  }

  if (ball.wicket) {
    sb.wickets += 1;
    bowler.wickets += 1;
    striker.out = true;
    if (sb.wickets < 10 && sim.yetToBat.length) {
      const newBatter = { name: sim.yetToBat.shift(), runs: 0, balls: 0, fours: 0, sixes: 0, onStrike: true };
      sim.allBatters.push(newBatter);
      sb.batters = [newBatter, nonStriker];
    }
  } else if (ball.runs % 2 === 1) {
    striker.onStrike = false;
    nonStriker.onStrike = true;
  }

  const endOfOver = ball.legal && sb.legalBalls % 6 === 0;
  if (endOfOver) sb.batters.forEach((b) => (b.onStrike = !b.onStrike));
  sb.bowler = { ...bowler };

  ball.score = { runs: sb.runs, wickets: sb.wickets, legalBalls: sb.legalBalls };

  // --- end of innings / match ---
  const allOut = sb.wickets >= 10;
  const oversDone = sb.legalBalls >= sb.oversPerInnings * 6;
  const chased = sb.innings === 2 && sb.runs >= sb.target;
  if (allOut || oversDone || chased) {
    ball.endOfInnings = true;
    if (sb.innings === 1) {
      sim.pendingSwitch = {
        battingCode: sb.bowlingTeam.code,
        innings: 2,
        target: sb.runs + 1,
        firstInnings: { teamCode: sb.battingTeam.code, runs: sb.runs, wickets: sb.wickets, legalBalls: sb.legalBalls },
      };
    } else {
      ball.result = chased
        ? `${sb.battingTeam.name} won by ${10 - sb.wickets} wickets`
        : `${sb.bowlingTeam.name} won by ${sb.target - 1 - sb.runs} runs`;
      // Loop forever: a new match starts, the other team bats first.
      sim.pendingSwitch = { battingCode: sb.bowlingTeam.code, innings: 1, target: null, firstInnings: null };
    }
  }
  return ball;
}

function templateCommentary(ball) {
  const who = `${ball.bowler} to ${ball.batter}`;
  if (ball.wicket) return `${who}, OUT! ${ball.wicket.kind}. Big breakthrough for the fielding side.`;
  if (ball.extras?.type === 'wide') return `${who}, wide. Drifts down the leg side.`;
  if (ball.extras?.type === 'noball') return `${who}, no-ball${ball.runs ? `, and ${ball.runs} off the bat` : ''}. Overstepped.`;
  const lines = {
    0: 'dot ball, beaten outside off.',
    1: 'pushed into the gap for a single.',
    2: 'driven into the deep, they come back for two.',
    3: 'placed in the gap and they run three.',
    4: 'FOUR! Cracking shot, races to the fence.',
    6: 'SIX! Launched into the stands.',
  };
  return `${who}, ${lines[ball.runs]}`;
}

function inningsSummary(sb) {
  const top = [...sim.allBatters].sort((a, b) => b.runs - a.runs)[0];
  const best = [...sim.bowlers].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0];
  const sixes = sim.allBatters.reduce((sum, b) => sum + b.sixes, 0);
  return {
    innings: sb.innings,
    teamCode: sb.battingTeam.code,
    score: { runs: sb.runs, wickets: sb.wickets, legalBalls: sb.legalBalls },
    summary: `${sb.battingTeam.name} finished on ${sb.runs}/${sb.wickets} in ${formatOvers(sb.legalBalls)} overs.`,
    highlights: [
      `${top.name} top-scored with ${top.runs} off ${top.balls} balls`,
      `${best.name} was the best bowler with ${best.wickets}/${best.runs}`,
      `${sixes} sixes were hit in the innings`,
    ],
  };
}

// ---------------------------------------------------------------------------
// Fake hub: history for replay + connected sockets
// ---------------------------------------------------------------------------

const hub = {
  started: false,
  history: structuredClone(DUMMY_MATCH_DETAIL.balls), // ball messages, oldest first
  sockets: new Set(),
  downUntil: 0, // simulated outage end time
  predictions: new Map(), // "userId|matchNumber-innings-over" -> { userId, bucket }
  points: new Map(DUMMY_LEADERBOARD.map((e) => [e.userId, { ...e }])), // userId -> { userId, name, points }
  chat: structuredClone(DUMMY_CHAT), // oldest first
  chatAttempts: new Map(), // userId -> timestamps of recent attempts (rate limit)
};

function broadcast(message) {
  for (const socket of hub.sockets) socket._deliver(message);
}

// ---------------------------------------------------------------------------
// Predictions (fake server side). The real rules live on the server too.
// ---------------------------------------------------------------------------

const lastBall = () => hub.history[hub.history.length - 1];

/** Sorted leaderboard with shared ranks for ties (1, 2, 2, 4...). */
function leaderboard() {
  const rows = [...hub.points.values()].sort((a, b) => b.points - a.points || a.name.localeCompare(b.name));
  let rank = 0;
  return rows.map((row, i) => {
    if (i === 0 || row.points !== rows[i - 1].points) rank = i + 1;
    return { ...row, rank };
  });
}

function botsPredict(open) {
  for (const bot of DUMMY_LEADERBOARD) {
    hub.predictions.set(`${bot.userId}|${overKey(open)}`, {
      userId: bot.userId,
      bucket: BUCKETS[Math.floor(Math.random() * BUCKETS.length)],
    });
  }
}
botsPredict(openOverFor(lastBall()));

/** Called after the last ball of an over: score every prediction for it. */
function scoreOver(ball) {
  const target = { matchNumber: ball.matchNumber, innings: ball.innings, over: ball.over };
  const runs = hub.history
    .filter((b) => b.matchNumber === ball.matchNumber && b.innings === ball.innings && b.over === ball.over)
    .reduce((sum, b) => sum + b.runs + (b.extras?.runs || 0), 0);

  for (const [key, prediction] of hub.predictions) {
    if (!key.endsWith(`|${overKey(target)}`)) continue;
    const row = hub.points.get(prediction.userId);
    if (row) row.points += predictionPoints(prediction.bucket, runs);
    hub.predictions.delete(key);
  }

  broadcast({ type: 'over_scored', ...target, runs, bucket: bucketOf(runs) });
  broadcast({ type: 'leaderboard', leaderboard: leaderboard() });
}

/** POST /api/matches/demo/predictions {innings, over, bucket} */
export async function fakeSubmitPrediction(user, { innings, over, bucket }) {
  await new Promise((resolve) => setTimeout(resolve, 400));
  const fail = (status, message) => Object.assign(new Error(message), { status });

  if (!user) throw fail(401, 'Log in to make a prediction.');
  if (!BUCKETS.includes(bucket)) throw fail(400, 'Bucket must be 0-5, 6-10 or 11+.');

  const open = openOverFor(lastBall());
  const isOpen = innings === open.innings && over === open.over;
  if (!isOpen) throw fail(409, 'Predictions for this over are closed. It has already started.');

  const key = `${user.id}|${overKey(open)}`;
  if (hub.predictions.has(key)) throw fail(409, 'You have already predicted this over.');

  hub.predictions.set(key, { userId: user.id, bucket });
  if (!hub.points.has(user.id)) hub.points.set(user.id, { userId: user.id, name: user.name, points: 0 });
  return { prediction: { ...open, bucket } };
}

/** GET /api/matches/demo/leaderboard */
export async function fakeGetLeaderboard() {
  await new Promise((resolve) => setTimeout(resolve, 500));
  return { leaderboard: leaderboard() };
}

// ---------------------------------------------------------------------------
// Chat (fake server side)
// ---------------------------------------------------------------------------

const CHAT_LIMIT = 5; // messages...
const CHAT_WINDOW_MS = 10_000; // ...per 10 seconds
const MAX_CHAT_LENGTH = 280;

// Stand-in for the real moderation (word list + LLM). Words only, kept short on purpose.
const BLOCKED_WORDS = ['idiot', 'stupid', 'moron', 'loser', 'chutiya', 'bc', 'mc', 'gandu', 'fuck', 'shit', 'bitch'];

function isAbusive(text) {
  const words = text.toLowerCase().split(/[^a-z]+/);
  return words.some((w) => BLOCKED_WORDS.includes(w));
}

function addChatMessage({ userId, name, text }) {
  const message = { id: `c${Date.now()}${Math.random().toString(36).slice(2, 6)}`, userId, name, text, createdAt: new Date().toISOString() };
  hub.chat.push(message);
  if (hub.chat.length > 100) hub.chat.shift();
  broadcast({ type: 'chat', message });
  return message;
}

/** GET /api/matches/demo/chat */
export async function fakeGetChat() {
  await new Promise((resolve) => setTimeout(resolve, 500));
  return { messages: structuredClone(hub.chat) };
}

/** POST /api/matches/demo/chat {text}. Order: auth -> validate -> rate limit -> moderation -> save. */
export async function fakePostChat(user, { text }) {
  await new Promise((resolve) => setTimeout(resolve, 300));
  const fail = (status, message, extra = {}) => Object.assign(new Error(message), { status, ...extra });

  if (!user) throw fail(401, 'Log in to chat.');
  const clean = (text || '').trim();
  if (!clean) throw fail(400, 'Message cannot be empty.');
  if (clean.length > MAX_CHAT_LENGTH) throw fail(400, `Keep it under ${MAX_CHAT_LENGTH} characters.`);

  // Sliding window: keep only attempts from the last 10 s.
  const now = Date.now();
  const recent = (hub.chatAttempts.get(user.id) || []).filter((t) => now - t < CHAT_WINDOW_MS);
  if (recent.length >= CHAT_LIMIT) {
    const retryAfter = Math.ceil((CHAT_WINDOW_MS - (now - recent[0])) / 1000);
    hub.chatAttempts.set(user.id, recent);
    throw fail(429, 'You are sending messages too fast.', { retryAfter });
  }
  recent.push(now);
  hub.chatAttempts.set(user.id, recent);

  if (isAbusive(clean)) throw fail(422, 'Your message was blocked for abusive language.');

  return { message: addChatMessage({ userId: user.id, name: user.name, text: clean }) };
}

// Bots react to big moments so the chat feels alive.
const REACTIONS = {
  W: ['WICKET!! 😱', 'Big moment in the game', 'What a delivery!', 'Gone! Huge breakthrough'],
  6: ['MASSIVE SIX 🚀', 'Into the stands!', 'What a hit!'],
  4: ['Shot! 🔥', 'Glorious boundary', 'Timing!'],
};
function botReact(ball) {
  const key = ball.wicket ? 'W' : ball.runs === 6 ? 6 : ball.runs === 4 ? 4 : null;
  if (!key || Math.random() < 0.4) return;
  const bot = DUMMY_LEADERBOARD[Math.floor(Math.random() * DUMMY_LEADERBOARD.length)];
  const lines = REACTIONS[key];
  addChatMessage({ userId: bot.userId, name: bot.name, text: lines[Math.floor(Math.random() * lines.length)] });
}

function tick() {
  const last = hub.history[hub.history.length - 1];
  const ball = { ...nextBall(), seq: last.seq + 1, matchId: 'demo', commentary: null };
  const message = { type: 'ball', ...ball, scoreboard: structuredClone(sim.sb) };

  hub.history.push(message);
  if (hub.history.length > HISTORY_LIMIT) hub.history.shift();
  broadcast(message);

  // Commentary is generated separately and never holds up the ball.
  setTimeout(() => {
    message.commentary = templateCommentary(ball);
    broadcast({ type: 'commentary', seq: ball.seq, text: message.commentary });
  }, COMMENTARY_DELAY_MS);

  setTimeout(() => botReact(ball), 1800);

  // Over finished (6th legal ball, or the innings ended early): score it, bots pick the next one.
  const overFinished = (ball.legal && ball.score.legalBalls % 6 === 0) || ball.endOfInnings;
  if (overFinished) {
    scoreOver(ball);
    botsPredict(openOverFor(ball));
  }

  if (ball.endOfInnings) {
    const summary = inningsSummary(message.scoreboard);
    setTimeout(() => broadcast({ type: 'innings_summary', ...summary }), SUMMARY_DELAY_MS);
  }
}

// Simulator controls (admin). The interval can only be 3 s or faster.
const simControl = { paused: false, intervalMs: BALL_INTERVAL_MS, timer: null };

function restartTimer() {
  clearInterval(simControl.timer);
  simControl.timer = simControl.paused ? null : setInterval(tick, simControl.intervalMs);
}

function ensureStarted() {
  if (hub.started) return;
  hub.started = true;
  restartTimer(); // keeps running even with no fans, like the real simulator
}

function simStatus() {
  return {
    paused: simControl.paused,
    intervalMs: simControl.intervalMs,
    lastSeq: lastBall().seq,
    connections: hub.sockets.size,
  };
}

/** POST /api/matches/demo/simulate {action, intervalMs}. Admin only (403 otherwise). */
export async function fakeSimulate(user, { action, intervalMs } = {}) {
  await new Promise((resolve) => setTimeout(resolve, 300));
  const fail = (status, message) => Object.assign(new Error(message), { status });
  if (!user) throw fail(401, 'Log in first.');
  if (user.role !== 'admin') throw fail(403, 'Only admins can control the simulator.');

  ensureStarted();
  if (action === 'pause') simControl.paused = true;
  if (action === 'resume') simControl.paused = false;
  if (action === 'next') tick();
  if (action === 'speed') {
    if (![3000, 1500, 1000].includes(intervalMs)) throw fail(400, 'Interval must be 3000, 1500 or 1000 ms.');
    simControl.intervalMs = intervalMs;
  }
  if (['pause', 'resume', 'speed'].includes(action)) restartTimer();
  return { simulator: simStatus() };
}

// ---------------------------------------------------------------------------
// Ask the match (fake). The real server builds facts from stored balls and an
// LLM phrases them. Here: simple rules. Every number comes from the sim state.
// ---------------------------------------------------------------------------

const REFUSAL = "I can only answer from this match's recorded data, and that isn't in it.";

export async function fakeAsk(question) {
  await new Promise((resolve) => setTimeout(resolve, 900)); // feels like an LLM call
  const q = (question || '').toLowerCase().trim();
  const fail = (status, message) => Object.assign(new Error(message), { status });
  if (!q) throw fail(400, 'Type a question first.');
  if (q.length > 300) throw fail(400, 'Keep the question under 300 characters.');

  const refuse = () => ({ answer: REFUSAL, refused: true });
  const ok = (answer) => ({ answer, refused: false });
  const has = (...words) => words.some((w) => q.includes(w));
  const sb = sim.sb;
  const team = sb.battingTeam.name;
  const overs = formatOvers(sb.legalBalls);
  const rr = sb.legalBalls ? ((sb.runs * 6) / sb.legalBalls).toFixed(2) : '0.00';

  // Outside the data: careers, other matches, weather, the future.
  if (has('career', 'average', 'ipl', 'world cup', 'last season', 'weather', 'pitch', 'will win', 'who will', 'predict')) {
    return refuse();
  }

  // A named player?
  const qWords = new Set(q.split(/[^a-z]+/));
  const findByName = (list) => list.find((p) => p.name.toLowerCase().split(' ').some((part) => qWords.has(part)));
  const batter = findByName(sim.allBatters);
  const bowler = findByName(sim.bowlers);
  if (batter || bowler) {
    const parts = [];
    if (batter) {
      const fours = `${batter.fours} four${batter.fours === 1 ? '' : 's'}`;
      const sixes = `${batter.sixes} six${batter.sixes === 1 ? '' : 'es'}`;
      parts.push(`${batter.name} has ${batter.runs} off ${batter.balls} balls (${fours}, ${sixes})${batter.out ? ', out' : ', not out'}`);
    }
    if (bowler) parts.push(`${bowler.name} has bowled ${formatOvers(bowler.legalBalls)} overs for ${bowler.runs} runs and ${bowler.wickets} wicket${bowler.wickets === 1 ? '' : 's'}`);
    return ok(`${parts.join('. ')}.`);
  }

  if (has('top scorer', 'most runs', 'highest score', 'best batter')) {
    const top = [...sim.allBatters].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0];
    return ok(`${top.name} is the top scorer this innings with ${top.runs} off ${top.balls} balls.`);
  }
  if (has('most wickets', 'best bowler', 'top bowler')) {
    const best = [...sim.bowlers].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0];
    return best.wickets
      ? ok(`${best.name} has the most wickets this innings: ${best.wickets} for ${best.runs}.`)
      : ok('No bowler has taken a wicket yet this innings.');
  }
  if (has('need', 'required', 'target', 'chase')) {
    if (sb.innings !== 2) return ok('There is no target yet; the first innings is still in progress.');
    const need = Math.max(0, sb.target - sb.runs);
    const left = sb.oversPerInnings * 6 - sb.legalBalls;
    const rrr = left > 0 ? ((need * 6) / left).toFixed(2) : '0.00';
    return ok(`${team} need ${need} runs off ${left} balls to reach ${sb.target}. Required rate: ${rrr}.`);
  }
  if (has('sixes', 'six')) {
    const sixes = sim.allBatters.reduce((s, b) => s + b.sixes, 0);
    return ok(`${team} have hit ${sixes} six${sixes === 1 ? '' : 'es'} this innings.`);
  }
  if (has('fours', 'four', 'boundaries')) {
    const fours = sim.allBatters.reduce((s, b) => s + b.fours, 0);
    return ok(`${team} have hit ${fours} four${fours === 1 ? '' : 's'} this innings.`);
  }
  if (has('run rate', 'runrate')) return ok(`${team} are scoring at ${rr} runs per over.`);
  if (has('extras')) return ok(`${team} have received ${sb.extras} extras this innings.`);
  if (has('batting', 'crease')) return ok(`At the crease: ${sb.batters.map((b) => b.name).join(' and ')}.`);
  if (has('bowling', 'bowler')) return sb.bowler ? ok(`${sb.bowler.name} is bowling.`) : refuse();
  if (has('score', 'how many runs', 'wickets', 'overs')) {
    return ok(`${team} are ${sb.runs}/${sb.wickets} after ${overs} overs (run rate ${rr}).`);
  }
  return refuse();
}

/** Same surface as the browser WebSocket: onopen, onmessage, onclose, close(). */
export class FakeSocket {
  constructor(url) {
    const params = new URL(url, window.location.origin).searchParams;
    this.since = Number(params.get('since') || 0);
    this.readyState = 0; // CONNECTING
    this.onopen = null;
    this.onmessage = null;
    this.onclose = null;
    ensureStarted();
    setTimeout(() => this._open(), 300); // fake network latency
  }

  _open() {
    if (this.readyState === 3) return;
    if (Date.now() < hub.downUntil) {
      this._closeWith(1006); // server unreachable
      return;
    }
    this.readyState = 1; // OPEN
    this.onopen?.({});
    const latestSeq = hub.history[hub.history.length - 1].seq;
    this._deliver({ type: 'hello', latestSeq });
    // Replay every missed ball in order, THEN join the live stream.
    for (const message of hub.history) {
      if (message.seq > this.since) this._deliver(message);
    }
    hub.sockets.add(this);
  }

  _deliver(message) {
    if (this.readyState === 1) this.onmessage?.({ data: JSON.stringify(message) });
  }

  _closeWith(code) {
    hub.sockets.delete(this);
    if (this.readyState === 3) return;
    this.readyState = 3; // CLOSED
    this.onclose?.({ code });
  }

  close() {
    this._closeWith(1000);
  }
}

/** Dev helper: cut every connection and refuse new ones for `ms` milliseconds. */
export function simulateNetworkDrop(ms = 6000) {
  hub.downUntil = Date.now() + ms;
  for (const socket of [...hub.sockets]) socket._closeWith(1006);
}
