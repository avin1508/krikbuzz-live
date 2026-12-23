// The cricket rules. Pure functions only: no database, no timers, and randomness is
// passed in. That makes every rule easy to unit test.
//
// "state" = everything about the current innings (score, batters, bowlers, strike).
// It is never saved. It is rebuilt by applying the innings' balls one by one.

// Rough T20 outcome weights (out of 100). 'wd' = wide, 'nb' = no-ball, 'W' = wicket.
export const OUTCOMES = [['0', 33], ['1', 30], ['2', 8], ['3', 1], ['4', 11], ['6', 5], ['W', 5], ['wd', 4], ['nb', 3]];
const NO_BALL_BAT_RUNS = [['0', 50], ['1', 30], ['4', 20]];
const WICKET_KINDS = [['caught', 55], ['bowled', 30], ['lbw', 15]];
const BOWLERS_PER_SIDE = 5; // the last 5 players bowl, one over each in turn

// Picks a value from [value, weight] pairs. random() returns 0 to 1, like Math.random.
export function pickWeighted(list, random = Math.random) {
  const totalWeight = list.reduce((sum, [, weight]) => sum + weight, 0);
  let r = random() * totalWeight;
  for (const [value, weight] of list) {
    r -= weight;
    if (r < 0) return value;
  }
  return list[list.length - 1][0];
}

// 62 legal balls → "10.2" (10 overs and 2 balls). Wides and no-balls never count.
export function formatOvers(legalBalls) {
  return `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
}

// Runs per over, 2 decimals. 87 runs off 62 balls → 8.42.
export function runRate(runs, legalBalls) {
  if (legalBalls === 0) return 0;
  return Number(((runs * 6) / legalBalls).toFixed(2));
}

// Match 1, 3, 5... teams[0] bats first; match 2, 4, 6... teams[1] does.
export function battingOrderFor(teams, matchNumber) {
  return matchNumber % 2 === 1 ? [teams[0], teams[1]] : [teams[1], teams[0]];
}

function newBatter(name) {
  return { name, runs: 0, balls: 0, fours: 0, sixes: 0, out: false };
}

export function startInnings({ innings, batting, bowling, oversPerInnings = 20, target = null, firstInnings = null }) {
  const [opener1, opener2, ...yetToBat] = batting.players;
  const bowlerOrder = bowling.players.slice(-BOWLERS_PER_SIDE);

  return {
    innings,
    oversPerInnings,
    target, // runs needed to win, only in the 2nd innings
    firstInnings, // { teamCode, runs, wickets, legalBalls }, only in the 2nd innings
    battingTeam: { code: batting.code, name: batting.name },
    bowlingTeam: { code: bowling.code, name: bowling.name },
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    extras: 0,
    batters: [newBatter(opener1), newBatter(opener2)], // everyone who has batted, in order
    striker: opener1,
    nonStriker: opener2,
    yetToBat,
    bowlerOrder,
    bowlers: bowlerOrder.map((name) => ({ name, legalBalls: 0, runs: 0, wickets: 0 })),
    currentBowler: null,
    ended: false,
    result: null, // set when the 2nd innings ends
  };
}

// Decides the next delivery: who faces, who bowls, what happens.
// It only reads the state; applyBall() is what changes it.
export function createDelivery(state, random = Math.random) {
  const over = Math.floor(state.legalBalls / 6);
  const delivery = {
    over,
    battingTeam: state.battingTeam.code,
    batter: state.striker,
    nonStriker: state.nonStriker,
    // A different bowler every over, so nobody bowls two overs in a row.
    bowler: state.bowlerOrder[over % state.bowlerOrder.length],
    runs: 0,
    extras: null,
    legal: true,
    wicket: null,
  };

  const outcome = pickWeighted(OUTCOMES, random);
  if (outcome === 'wd') {
    delivery.legal = false;
    delivery.extras = { type: 'wide', runs: 1 };
  } else if (outcome === 'nb') {
    delivery.legal = false;
    delivery.extras = { type: 'noball', runs: 1 };
    delivery.runs = Number(pickWeighted(NO_BALL_BAT_RUNS, random));
  } else if (outcome === 'W') {
    delivery.wicket = { kind: pickWeighted(WICKET_KINDS, random), playerOut: state.striker };
  } else {
    delivery.runs = Number(outcome);
  }
  return delivery;
}

function swapStrike(state) {
  [state.striker, state.nonStriker] = [state.nonStriker, state.striker];
}

function plural(count, word) {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}

function matchResult(state) {
  if (state.runs >= state.target) {
    return `${state.battingTeam.name} won by ${plural(10 - state.wickets, 'wicket')}`;
  }
  const margin = state.target - 1 - state.runs;
  if (margin === 0) return 'Match tied';
  return `${state.bowlingTeam.name} won by ${plural(margin, 'run')}`;
}

// Applies one ball and returns the NEW state; the old state is not changed.
// The live simulator and the rebuild-from-database code both use this,
// so the scoreboard is always calculated the same way.
export function applyBall(previous, ball) {
  const state = structuredClone(previous);
  const extraRuns = ball.extras?.runs ?? 0;
  const totalRuns = ball.runs + extraRuns;
  const striker = state.batters.find((b) => b.name === ball.batter);
  const bowler = state.bowlers.find((b) => b.name === ball.bowler);

  // Team and bowler: every run counts, but only legal balls move the over on.
  state.runs += totalRuns;
  state.extras += extraRuns;
  if (ball.legal) state.legalBalls += 1;
  bowler.runs += totalRuns;
  if (ball.legal) bowler.legalBalls += 1;
  state.currentBowler = ball.bowler;

  // Batter: a wide is not a ball faced, a no-ball is. Extras are never the batter's runs.
  if (ball.extras?.type !== 'wide') {
    striker.balls += 1;
    striker.runs += ball.runs;
    if (ball.runs === 4) striker.fours += 1;
    if (ball.runs === 6) striker.sixes += 1;
  }

  if (ball.wicket) {
    state.wickets += 1;
    bowler.wickets += 1;
    striker.out = true;
    // The new batter comes in on strike.
    if (state.wickets < 10 && state.yetToBat.length > 0) {
      const next = state.yetToBat.shift();
      state.batters.push(newBatter(next));
      state.striker = next;
    }
  } else if (ball.runs % 2 === 1) {
    swapStrike(state); // odd runs: the batters cross
  }

  // End of the over: the other batter faces the next one.
  if (ball.legal && state.legalBalls % 6 === 0) swapStrike(state);

  const allOut = state.wickets >= 10;
  const oversDone = state.legalBalls >= state.oversPerInnings * 6;
  const chased = state.innings === 2 && state.runs >= state.target;
  if (allOut || oversDone || chased) {
    state.ended = true;
    if (state.innings === 2) state.result = matchResult(state);
  }
  return state;
}

// The scoreboard the API sends: team score plus the two batters at the crease and the bowler.
export function toScoreboard(state) {
  const atCrease = [state.striker, state.nonStriker]
    .map((name) => state.batters.find((b) => b.name === name))
    .filter((b) => b && !b.out);
  const bowler = state.bowlers.find((b) => b.name === state.currentBowler);

  return {
    innings: state.innings,
    oversPerInnings: state.oversPerInnings,
    battingTeam: state.battingTeam,
    bowlingTeam: state.bowlingTeam,
    runs: state.runs,
    wickets: state.wickets,
    legalBalls: state.legalBalls,
    overs: formatOvers(state.legalBalls),
    runRate: runRate(state.runs, state.legalBalls),
    extras: state.extras,
    target: state.target,
    firstInnings: state.firstInnings,
    batters: atCrease.map(({ name, runs, balls, fours, sixes }) => ({
      name,
      runs,
      balls,
      fours,
      sixes,
      onStrike: name === state.striker,
    })),
    bowler: bowler ? { ...bowler } : null,
  };
}
