// Turns the stored balls of one match into plain facts: every number "Ask the match"
// or the innings summary may use is calculated HERE, by code, never by the AI.
// (Even sums like "runs needed" are done here, so the AI never has to do arithmetic.)
import { formatOvers, runRate } from '../match/engine.js';

const ALL_OUT = 10;
const BALLS_PER_INNINGS = 120;

function inningsFacts(match, balls, innings, target) {
  const battingCode = balls[0].battingTeam;
  const teamName = (code) => match.teams.find((t) => t.code === code)?.name ?? code;
  const bowlingCode = match.teams.find((t) => t.code !== battingCode)?.code;

  const batters = new Map(); // name → stats, in batting order
  const bowlers = new Map();
  const batterOf = (name) => {
    if (!batters.has(name)) batters.set(name, { name, runs: 0, balls: 0, fours: 0, sixes: 0, status: 'not out' });
    return batters.get(name);
  };
  const bowlerOf = (name) => {
    if (!bowlers.has(name)) bowlers.set(name, { name, legalBalls: 0, runs: 0, wickets: 0, wides: 0, noBalls: 0 });
    return bowlers.get(name);
  };

  const fallOfWickets = [];
  let extras = 0;
  for (const ball of balls) {
    const batter = batterOf(ball.batter);
    batterOf(ball.nonStriker);
    const bowler = bowlerOf(ball.bowler);

    batter.runs += ball.runs;
    if (ball.runs === 4) batter.fours += 1;
    if (ball.runs === 6) batter.sixes += 1;
    if (ball.extras?.type !== 'wide') batter.balls += 1; // a wide is not a ball faced

    bowler.runs += ball.runs + (ball.extras?.runs ?? 0);
    if (ball.legal) bowler.legalBalls += 1;
    if (ball.extras?.type === 'wide') bowler.wides += 1;
    if (ball.extras?.type === 'noball') bowler.noBalls += 1;
    extras += ball.extras?.runs ?? 0;

    if (ball.wicket) {
      bowler.wickets += 1;
      batterOf(ball.wicket.playerOut).status = `out, ${ball.wicket.kind}, bowler ${ball.bowler}`;
      fallOfWickets.push({
        wicket: ball.score.wickets,
        score: `${ball.score.runs}/${ball.score.wickets}`,
        batter: ball.wicket.playerOut,
        overs: formatOvers(ball.score.legalBalls),
      });
    }
  }

  const last = balls.at(-1);
  const { runs, wickets, legalBalls } = last.score;
  const allBatters = [...batters.values()];
  const facts = {
    innings,
    battingTeam: teamName(battingCode),
    bowlingTeam: teamName(bowlingCode),
    runs,
    wickets,
    overs: formatOvers(legalBalls),
    runRate: runRate(runs, legalBalls),
    extras,
    fours: allBatters.reduce((sum, b) => sum + b.fours, 0),
    sixes: allBatters.reduce((sum, b) => sum + b.sixes, 0),
    completed: last.endOfInnings,
    batters: allBatters,
    bowlers: [...bowlers.values()].map(({ legalBalls: lb, ...b }) => ({ ...b, overs: formatOvers(lb) })),
    fallOfWickets,
  };
  if (target) {
    facts.target = target;
    if (!last.endOfInnings) {
      facts.runsNeeded = Math.max(0, target - runs);
      facts.ballsLeft = BALLS_PER_INNINGS - legalBalls;
      facts.wicketsLeft = ALL_OUT - wickets;
    }
  }
  return facts;
}

// Players with the best value of `score` (ties included), e.g. two batters on 45.
function leaders(players, score, better) {
  let best = [];
  for (const p of players) {
    if (!best.length || better(p, best[0]) > 0) best = [p];
    else if (better(p, best[0]) === 0) best.push(p);
  }
  return best.map(score);
}

// balls: every stored ball of ONE match (matchNumber), in seq order.
export function buildFacts(match, matchNumber, balls) {
  const facts = {
    match: match.title,
    matchNumber,
    status: balls.at(-1)?.result ? 'finished' : balls.length ? 'in progress' : 'not started',
    result: balls.at(-1)?.result ?? null,
    innings: [],
  };
  if (!balls.length) return facts;

  const first = balls.filter((b) => b.innings === 1);
  const second = balls.filter((b) => b.innings === 2);
  if (first.length) facts.innings.push(inningsFacts(match, first, 1, null));
  if (second.length) facts.innings.push(inningsFacts(match, second, 2, first.at(-1).score.runs + 1));

  const batters = facts.innings.flatMap((i) => i.batters.map((b) => ({ ...b, team: i.battingTeam })));
  const bowlers = facts.innings.flatMap((i) => i.bowlers.map((b) => ({ ...b, team: i.bowlingTeam })));
  facts.topScorers = leaders(batters, (b) => `${b.name} (${b.team}) ${b.runs} off ${b.balls}`, (a, b) => a.runs - b.runs);
  facts.bestBowlers = bowlers.some((b) => b.wickets)
    ? leaders(bowlers, (b) => `${b.name} (${b.team}) ${b.wickets}/${b.runs}`, (a, b) => a.wickets - b.wickets || b.runs - a.runs)
    : [];
  facts.mostSixes = batters.some((b) => b.sixes) ? leaders(batters, (b) => `${b.name} ${b.sixes}`, (a, b) => a.sixes - b.sixes) : [];

  const current = facts.innings.at(-1);
  if (!current.completed) {
    const lastBall = balls.at(-1);
    const atCrease = [lastBall.batter, lastBall.nonStriker].filter((name) => name !== lastBall.wicket?.playerOut);
    facts.now = { batting: current.battingTeam, bowler: lastBall.bowler, batters: atCrease };
  }
  return facts;
}
