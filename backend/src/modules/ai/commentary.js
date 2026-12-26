// Commentary (M6a), in two steps so the live feed never waits for an AI:
//   1. every ball is saved with a template line built from its own data (instant, free)
//   2. when an over ends, and someone is watching, ONE AI call writes lines for all of
//      that over's balls; they replace the templates and are pushed to fans.
// One call per over (not per ball) keeps us inside the free AI quota.
import { Ball } from '../match/ball.model.js';
import { askLlm, llmEnabled } from './llm.js';
import { onlyKnownNumbers } from './grounding.js';
import { isWatched } from './watchers.js';

// "14.1": over and ball of this delivery, the way commentators say it.
export function ballLabel(ball) {
  const before = ball.legal ? ball.score.legalBalls - 1 : ball.score.legalBalls;
  return `${Math.floor(before / 6)}.${(before % 6) + 1}`;
}

// Same ball → same line (chosen by seq), so a replay shows the same text.
function pick(lines, seq) {
  return lines[seq % lines.length];
}

export function templateLine(ball) {
  const { batter, bowler, runs, extras, wicket, seq } = ball;
  let line;
  if (wicket) {
    line = pick([`OUT! ${wicket.playerOut} is ${wicket.kind}, ${bowler} gets the wicket.`, `${bowler} strikes! ${wicket.playerOut} goes, ${wicket.kind}.`], seq);
  } else if (extras?.type === 'wide') {
    line = `Wide from ${bowler}, an extra run.`;
  } else if (extras?.type === 'noball') {
    line = runs ? `No-ball from ${bowler}, and ${batter} adds ${runs} off it.` : `No-ball from ${bowler}.`;
  } else if (runs === 6) {
    line = pick([`SIX! ${batter} hits ${bowler} for a maximum.`, `${batter} sends ${bowler} for SIX!`], seq);
  } else if (runs === 4) {
    line = pick([`FOUR! ${batter} finds the boundary off ${bowler}.`, `${batter} hits ${bowler} for FOUR.`], seq);
  } else if (runs === 0) {
    line = pick([`Dot ball, ${bowler} keeps ${batter} quiet.`, `No run, good ball from ${bowler}.`], seq);
  } else {
    line = runs === 1 ? `${batter} takes a single off ${bowler}.` : `${batter} picks up ${runs} runs off ${bowler}.`;
  }
  if (ball.result) return `${line} ${ball.result}.`;
  if (ball.endOfInnings) return `${line} End of the innings at ${ball.score.runs}/${ball.score.wickets}.`;
  return line;
}

// What the AI may use for one ball. Nothing else reaches it.
function ballFacts(ball) {
  return {
    seq: ball.seq,
    over: ballLabel(ball),
    bowler: ball.bowler,
    batter: ball.batter,
    runsOffBat: ball.runs,
    extra: ball.extras ? `${ball.extras.type}, ${ball.extras.runs} run` : null,
    wicket: ball.wicket ? `${ball.wicket.playerOut} out, ${ball.wicket.kind}` : null,
    scoreAfter: `${ball.score.runs}/${ball.score.wickets}`,
    endOfInnings: ball.endOfInnings,
    result: ball.result,
  };
}

const SYSTEM_PROMPT = `You are a lively cricket commentator. For each ball in the list, write ONE short line (at most 20 words).
Use only that ball's facts: names, runs, extra, wicket, score. Do not add shot types, field positions,
distances, crowd reactions or any number that is not in the facts.
Reply only with JSON: {"lines":[{"seq":<seq>,"text":"..."}]}, one entry per ball, with the same seq values.`;

// Returns Map(seq → AI line). Lines that fail a check are left out (the template stays).
export async function aiLinesForOver(balls, { ask = askLlm } = {}) {
  const facts = balls.map(ballFacts);
  const reply = await ask('commentary', { system: SYSTEM_PROMPT, user: JSON.stringify(facts), maxTokens: 1000, json: true, timeoutMs: 15000, temperature: 0.8 });

  const lines = new Map();
  for (const fact of facts) {
    const text = reply.lines?.find((l) => l.seq === fact.seq)?.text;
    const ok = typeof text === 'string' && text.trim() && text.length <= 200 && onlyKnownNumbers(text, fact);
    if (ok) lines.set(fact.seq, text.trim());
  }
  return lines;
}

// Runs on the leader when a ball ends an over. Saves the AI lines and returns live messages.
export async function aiCommentaryForOver(lastBall, { ask = askLlm, watched = isWatched, enabled = llmEnabled } = {}) {
  if (!enabled('commentary') || !(await watched(lastBall.matchId))) return [];

  const { matchId, matchNumber, innings, over } = lastBall;
  const balls = await Ball.find({ matchId, matchNumber, innings, over }).sort({ seq: 1 }).lean();
  let lines;
  try {
    lines = await aiLinesForOver(balls, { ask });
  } catch (err) {
    console.warn('AI commentary unavailable, keeping template lines:', err.message);
    return [];
  }

  const messages = [];
  for (const [seq, text] of lines) {
    await Ball.updateOne({ matchId, seq }, { commentary: text });
    messages.push({ type: 'commentary', matchId, seq, text, source: 'ai' });
  }
  return messages;
}
