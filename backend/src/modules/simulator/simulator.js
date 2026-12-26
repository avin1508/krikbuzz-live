// Bowls one ball every simSpeedMs, forever: innings 1 → innings 2 → next match → ...
import { Match } from '../match/match.model.js';
import { Ball } from '../match/ball.model.js';
import { applyBall, createDelivery, toScoreboard } from '../match/engine.js';
import { loadLiveState, newInnings, pruneOldMatches } from '../match/match.service.js';
import { matchEvents } from '../match/match.events.js';
import { templateLine } from '../ai/commentary.js';

export class Simulator {
  constructor(matchId, { random = Math.random } = {}) {
    this.matchId = matchId;
    this.random = random; // tests pass a fixed sequence to get the same balls every run
    this.timer = null;
    this.running = false;
    this.busy = false; // true while a ball is being created and saved
  }

  // Reads where the match is from the database, so a restart continues the same match.
  async init() {
    this.match = await Match.findById(this.matchId).lean();
    const { lastSeq, matchNumber, state } = await loadLiveState(this.match);
    this.lastSeq = lastSeq;
    this.matchNumber = matchNumber;
    this.state = state;
  }

  async start() {
    await this.init();
    this.running = true;
    this.scheduleNext();
    console.log(`Simulator started for "${this.matchId}" at seq ${this.lastSeq}`);
  }

  stop() {
    this.running = false;
    clearTimeout(this.timer);
  }

  // setTimeout after each ball (not setInterval): if the database is slow,
  // the next ball waits instead of two ticks running at once.
  // The time spent saving is subtracted, so balls stay simSpeedMs apart
  // instead of simSpeedMs + database time.
  scheduleNext(spentMs = 0) {
    if (!this.running) return;
    const delay = Math.max(0, this.match.simSpeedMs - spentMs);
    this.timer = setTimeout(() => this.tick(), delay);
  }

  async tick() {
    const startedAt = Date.now();
    this.busy = true;
    try {
      await this.bowlOne();
    } catch (err) {
      // e.g. database briefly down. Nothing was saved, so the same ball is tried next tick.
      console.error('Simulator tick failed:', err.message);
    } finally {
      this.busy = false;
    }
    const spentMs = Date.now() - startedAt;
    if (spentMs > 1000) console.warn(`Slow ball: saving seq ${this.lastSeq} took ${spentMs} ms`);
    this.scheduleNext(spentMs);
  }

  // Admin commands from POST /simulate (see control.js). Every instance hears them;
  // only the running simulator (the leader) acts.
  handleCommand(command) {
    if (!this.running || command.matchId !== this.matchId) return;
    if (command.action === 'speed') {
      this.match.simSpeedMs = command.intervalMs; // used from the next ball on
    }
    if (command.action === 'next') this.bowlNow();
  }

  // Bowls a ball now instead of waiting for the timer. If a ball is being saved
  // at this moment, we do nothing: two at once would both try the same seq.
  bowlNow() {
    if (this.busy) return;
    clearTimeout(this.timer);
    this.tick();
  }

  // Creates, saves and announces one ball. Returns the saved ball.
  async bowlOne() {
    if (this.state.ended) this.startNextInnings();

    const delivery = createDelivery(this.state, this.random);
    const next = applyBall(this.state, delivery);
    const ball = {
      matchId: this.matchId,
      seq: this.lastSeq + 1,
      matchNumber: this.matchNumber,
      innings: this.state.innings,
      ...delivery,
      score: { runs: next.runs, wickets: next.wickets, legalBalls: next.legalBalls },
      endOfInnings: next.ended,
      result: next.result,
    };
    // Instant line from the ball's own data; the AI may replace it when the over ends.
    ball.commentary = templateLine(ball);

    let saved;
    try {
      saved = await Ball.create(ball);
    } catch (err) {
      // Someone else already saved this seq (the unique index refused ours).
      // Re-read the match from the database instead of writing a duplicate.
      if (err.code === 11000) {
        await this.init();
        return null;
      }
      throw err;
    }

    // Move forward only after the ball is safely stored.
    this.lastSeq = ball.seq;
    this.state = next;

    // The scoreboard travels with the event (it is not stored), so fans get
    // the new score in the same message as the ball.
    const json = saved.toJSON();
    matchEvents.emit('ball', { ball: json, scoreboard: toScoreboard(next) });
    return json;
  }

  startNextInnings() {
    const finished = this.state;
    if (finished.innings === 1) {
      const firstInningsScore = { runs: finished.runs, wickets: finished.wickets, legalBalls: finished.legalBalls };
      this.state = newInnings(this.match, this.matchNumber, 2, firstInningsScore);
      return;
    }

    // Match over: the next one starts straight away (a ball every few seconds, always).
    this.matchNumber += 1;
    this.state = newInnings(this.match, this.matchNumber, 1);
    pruneOldMatches(this.matchId, this.matchNumber).catch((err) => {
      console.error('Deleting old balls failed:', err.message);
    });
  }
}
