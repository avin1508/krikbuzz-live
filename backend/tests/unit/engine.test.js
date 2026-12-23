// Unit tests for the cricket rules. No database: just state in, state out.
import {
  applyBall,
  createDelivery,
  formatOvers,
  pickWeighted,
  runRate,
  startInnings,
  toScoreboard,
} from '../../src/modules/match/engine.js';
import { DEMO_MATCH } from '../../src/modules/match/teams.js';

const [MUM, CHE] = DEMO_MATCH.teams;

function firstInnings() {
  return startInnings({ innings: 1, batting: MUM, bowling: CHE });
}

function chase(target) {
  return startInnings({
    innings: 2,
    batting: CHE,
    bowling: MUM,
    target,
    firstInnings: { teamCode: 'MUM', runs: target - 1, wickets: 5, legalBalls: 120 },
  });
}

// Builds the next ball by hand, e.g. bowl(state, { runs: 4 }) or bowl(state, { extra: 'wide' }).
function bowl(state, { runs = 0, extra = null, out = false } = {}) {
  const over = Math.floor(state.legalBalls / 6);
  return applyBall(state, {
    over,
    batter: state.striker,
    nonStriker: state.nonStriker,
    bowler: state.bowlerOrder[over % state.bowlerOrder.length],
    runs,
    extras: extra ? { type: extra, runs: 1 } : null,
    legal: !extra,
    wicket: out ? { kind: 'bowled', playerOut: state.striker } : null,
  });
}

function bowlMany(state, count, options) {
  let s = state;
  for (let i = 0; i < count; i += 1) s = bowl(s, options);
  return s;
}

describe('overs and run rate', () => {
  test('formatOvers counts 6 legal balls per over', () => {
    expect(formatOvers(0)).toBe('0.0');
    expect(formatOvers(62)).toBe('10.2');
    expect(formatOvers(120)).toBe('20.0');
  });

  test('runRate is runs per over, 2 decimals, and 0 before the first ball', () => {
    expect(runRate(87, 62)).toBe(8.42);
    expect(runRate(0, 0)).toBe(0);
  });
});

describe('extras', () => {
  test('a wide adds 1 run but no legal ball, and is not a ball faced', () => {
    const s = bowl(firstInnings(), { extra: 'wide' });

    expect(s.runs).toBe(1);
    expect(s.extras).toBe(1);
    expect(s.legalBalls).toBe(0);
    expect(s.batters[0].balls).toBe(0);
  });

  test('a no-ball adds 1 extra plus the bat runs, no legal ball, but counts as faced', () => {
    const s = bowl(firstInnings(), { extra: 'noball', runs: 4 });

    expect(s.runs).toBe(5);
    expect(s.legalBalls).toBe(0);
    expect(s.batters[0]).toMatchObject({ runs: 4, balls: 1, fours: 1 });
  });

  test('an over needs 6 legal balls, however many extras are bowled', () => {
    let s = firstInnings();
    s = bowl(s, { extra: 'wide' });
    s = bowlMany(s, 5);
    s = bowl(s, { extra: 'noball' });

    expect(formatOvers(s.legalBalls)).toBe('0.5');
    expect(bowl(s).legalBalls).toBe(6);
  });
});

describe('strike', () => {
  test('odd runs swap the strike, even runs do not', () => {
    const start = firstInnings();

    expect(bowl(start, { runs: 1 }).striker).toBe(start.nonStriker);
    expect(bowl(start, { runs: 2 }).striker).toBe(start.striker);
  });

  test('the strike swaps at the end of an over', () => {
    const start = firstInnings();
    const afterOver = bowlMany(start, 6); // six dots

    expect(afterOver.striker).toBe(start.nonStriker);
  });

  test('a single off the last ball keeps the same batter on strike for the next over', () => {
    const start = firstInnings();
    let s = bowlMany(start, 5);
    s = bowl(s, { runs: 1 }); // cross, then end-of-over swap

    expect(s.striker).toBe(start.striker);
  });
});

describe('wickets and bowlers', () => {
  test('a wicket adds to wickets and the bowler, and the next batter walks in on strike', () => {
    const start = firstInnings();
    const s = bowl(start, { out: true });

    expect(s.wickets).toBe(1);
    expect(s.bowlers[0].wickets).toBe(1);
    expect(s.striker).toBe(MUM.players[2]);
    expect(s.batters.find((b) => b.name === start.striker).out).toBe(true);
  });

  test('the bowler changes every over', () => {
    const s = bowlMany(firstInnings(), 6);
    const nextBall = createDelivery(s, () => 0);

    expect(s.currentBowler).toBe(s.bowlerOrder[0]);
    expect(nextBall.bowler).toBe(s.bowlerOrder[1]);
  });
});

describe('end of innings and result', () => {
  test('ends at 10 wickets', () => {
    const s = bowlMany(firstInnings(), 10, { out: true });

    expect(s.wickets).toBe(10);
    expect(s.ended).toBe(true);
    expect(s.result).toBeNull(); // only the 2nd innings has a result
  });

  test('ends after 20 overs (120 legal balls)', () => {
    const s = bowlMany(firstInnings(), 120);

    expect(s.ended).toBe(true);
    expect(formatOvers(s.legalBalls)).toBe('20.0');
  });

  test('a successful chase ends the match: "won by N wickets"', () => {
    let s = chase(10);
    s = bowl(s, { out: true });
    s = bowl(s, { runs: 6 });
    s = bowl(s, { runs: 4 });

    expect(s.ended).toBe(true);
    expect(s.result).toBe('Chennai Cyclones won by 9 wickets');
  });

  test('a defended total: "won by N runs"', () => {
    const s = bowlMany(chase(30), 120, { runs: 0 });

    expect(s.result).toBe('Mumbai Monsoons won by 29 runs');
  });

  test('scores level after 20 overs: "Match tied"', () => {
    let s = chase(2);
    s = bowl(s, { runs: 1 });
    s = bowlMany(s, 119);

    expect(s.result).toBe('Match tied');
  });
});

describe('random simulation stays valid', () => {
  test('1000 innings: score always adds up and limits are never broken', () => {
    for (let i = 0; i < 1000; i += 1) {
      let s = firstInnings();
      let total = 0;
      while (!s.ended) {
        const delivery = createDelivery(s);
        total += delivery.runs + (delivery.extras?.runs ?? 0);
        s = applyBall(s, delivery);
      }

      expect(s.runs).toBe(total);
      expect(s.wickets).toBeLessThanOrEqual(10);
      expect(s.legalBalls).toBeLessThanOrEqual(120);
      expect(s.batters.reduce((sum, b) => sum + b.runs, 0) + s.extras).toBe(s.runs);
    }
  });

  test('pickWeighted follows the weights', () => {
    expect(pickWeighted([['a', 1], ['b', 1]], () => 0.1)).toBe('a');
    expect(pickWeighted([['a', 1], ['b', 1]], () => 0.9)).toBe('b');
  });
});

describe('toScoreboard', () => {
  test('shows the score, the two batters at the crease with strike, and the bowler', () => {
    let s = firstInnings();
    s = bowl(s, { runs: 4 });
    s = bowl(s, { runs: 1 });
    const board = toScoreboard(s);

    expect(board).toMatchObject({ runs: 5, wickets: 0, legalBalls: 2, overs: '0.2', runRate: 15 });
    // The single swapped the strike, so the 2nd opener is now on strike (listed first).
    expect(board.batters).toEqual([
      { name: MUM.players[1], runs: 0, balls: 0, fours: 0, sixes: 0, onStrike: true },
      { name: MUM.players[0], runs: 5, balls: 2, fours: 1, sixes: 0, onStrike: false },
    ]);
    expect(board.bowler).toMatchObject({ name: s.bowlerOrder[0], legalBalls: 2, runs: 5 });
  });
});
