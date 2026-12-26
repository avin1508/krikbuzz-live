// G2: when an innings ends, a one-line summary and 3 highlights.
// Built from the same code-made facts as "Ask the match", with the same number check.
// No AI (or a failed check) → a template summary from the facts.
import { Match } from '../match/match.model.js';
import { factsFor } from '../ask/ask.service.js';
import { askLlm, llmEnabled } from './llm.js';
import { onlyKnownNumbers } from './grounding.js';
import { isWatched } from './watchers.js';
import { InningsSummary } from './inningsSummary.model.js';

function best(list, better) {
  return list.reduce((top, p) => (better(p, top) > 0 ? p : top), list[0]);
}

export function templateSummary(inn, result) {
  const top = best(inn.batters, (a, b) => a.runs - b.runs);
  const bowler = best(inn.bowlers, (a, b) => a.wickets - b.wickets || b.runs - a.runs);
  const ending = result ? ` ${result}.` : '';
  return {
    summary: `${inn.battingTeam} finished on ${inn.runs}/${inn.wickets} in ${inn.overs} overs.${ending}`,
    highlights: [
      `${top.name} top-scored with ${top.runs} off ${top.balls} balls`,
      `${bowler.name} was the pick of the bowlers with ${bowler.wickets}/${bowler.runs}`,
      `${inn.fours} fours and ${inn.sixes} sixes in the innings`,
    ],
  };
}

const SYSTEM_PROMPT = `You write a short summary of one cricket innings from the JSON facts given.
Use only names and numbers that appear in the facts; never calculate new numbers or add outside details.
Reply only with JSON: {"summary": "<one sentence>", "highlights": ["...", "...", "..."]} with exactly 3 highlights,
each under 20 words.`;

async function aiSummary(facts, inn, ask) {
  const reply = await ask('summary', {
    system: SYSTEM_PROMPT,
    user: JSON.stringify({ match: facts.match, result: facts.result, innings: inn }),
    maxTokens: 600,
    json: true,
    timeoutMs: 15000,
  });
  const texts = [reply.summary, ...(Array.isArray(reply.highlights) ? reply.highlights : [])];
  const valid =
    reply.highlights?.length === 3 &&
    texts.every((t) => typeof t === 'string' && t.trim() && t.length <= 300 && onlyKnownNumbers(t, inn, facts.result ?? ''));
  return valid ? { summary: reply.summary.trim(), highlights: reply.highlights.map((h) => h.trim()) } : null;
}

// Runs on the leader when a ball ends an innings. Saves the summary and returns the live message.
export async function inningsSummaryAfterBall(ball, { ask = askLlm, watched = isWatched, enabled = llmEnabled } = {}) {
  const match = await Match.findById(ball.matchId).lean();
  const facts = await factsFor(match, ball.matchNumber);
  const inn = facts.innings.find((i) => i.innings === ball.innings);
  const result = ball.innings === 2 ? facts.result : null;

  let made = null;
  if (enabled('summary') && (await watched(ball.matchId))) {
    try {
      made = await aiSummary(facts, inn, ask);
    } catch (err) {
      console.warn('AI summary unavailable, using template:', err.message);
    }
  }
  const source = made ? 'ai' : 'template';
  made ??= templateSummary(inn, result);

  const doc = {
    matchId: ball.matchId,
    matchNumber: ball.matchNumber,
    innings: ball.innings,
    teamCode: ball.battingTeam,
    score: ball.score,
    ...made,
    source,
  };
  // upsert: running twice for the same innings keeps one summary.
  await InningsSummary.updateOne(
    { matchId: doc.matchId, matchNumber: doc.matchNumber, innings: doc.innings },
    { $set: doc },
    { upsert: true },
  );
  return { type: 'innings_summary', ...doc };
}

