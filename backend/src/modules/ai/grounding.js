// The guard against invented stats: every number in an AI reply must appear in the
// data we gave the AI. "Kabir hit 15 off 8" passes only if 15 and 8 are in the facts.
// If a number isn't there, we don't send the reply; the caller uses its fallback.

export function numbersIn(text) {
  return String(text).match(/\d+(?:\.\d+)?/g) ?? [];
}

// sources: the facts object(s) and any other text the reply may quote (e.g. the question).
export function onlyKnownNumbers(reply, ...sources) {
  const known = new Set(sources.flatMap((s) => numbersIn(typeof s === 'string' ? s : JSON.stringify(s))));
  return numbersIn(reply).every((n) => known.has(n));
}
