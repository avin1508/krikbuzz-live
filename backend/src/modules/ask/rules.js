// Answers the common questions straight from the facts, with no AI.
// Used when the AI is unavailable, or when its answer failed the number check.
// Returns null when no rule fits (the caller then refuses).

const OUTSIDE_THIS_MATCH = /\b(last|previous|yesterday|career|season|average|record|ipl|world cup|ranking)\b/;

function list(items) {
  return items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items.at(-1)}` : items[0];
}

export function answerFromRules(question, facts) {
  const q = question.toLowerCase();
  if (OUTSIDE_THIS_MATCH.test(q)) return null; // we only know this match
  if (!facts.innings.length) return facts.status === 'not started' ? "The match hasn't started yet." : null;

  const current = facts.innings.at(-1);
  const score = (i) => `${i.battingTeam} ${i.runs}/${i.wickets} in ${i.overs} overs`;

  if (/top scorer|highest score|most runs/.test(q)) return `Top scorer: ${list(facts.topScorers)}.`;
  if (/best bowler|most wickets|best figures/.test(q)) {
    return facts.bestBowlers.length ? `Best bowling: ${list(facts.bestBowlers)}.` : 'No wickets have fallen yet.';
  }
  if (/most sixes/.test(q)) return facts.mostSixes.length ? `Most sixes: ${list(facts.mostSixes)}.` : 'No sixes yet.';
  if (/how many sixes/.test(q)) return `${current.sixes} sixes in innings ${current.innings} so far.`;
  if (/run ?rate/.test(q)) return `${current.battingTeam} are scoring at ${current.runRate} runs per over.`;
  if (/target|need|required|to win/.test(q) && current.target) {
    if (current.runsNeeded === undefined) return `The target was ${current.target}. ${facts.result ?? ''}`.trim();
    return `${current.battingTeam} need ${current.runsNeeded} off ${current.ballsLeft} balls (target ${current.target}).`;
  }
  if (/who won|result|winner/.test(q)) return facts.result ?? 'The match is still in progress.';
  if (/extras/.test(q)) return `${current.extras} extras in innings ${current.innings}.`;
  if (/who.*(bowling)|current bowler/.test(q) && facts.now) return `${facts.now.bowler} is bowling.`;
  if (/who.*(batting|on strike|at the crease|in the middle)/.test(q) && facts.now) {
    return `${list(facts.now.batters)} at the crease for ${facts.now.batting}.`;
  }
  if (/score|how many runs|total/.test(q)) return facts.innings.map(score).join('; ') + '.';
  return null;
}
