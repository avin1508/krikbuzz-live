// Pure prediction rules (no database), so they are easy to unit test.

export const BUCKETS = ['0-5', '6-10', '11+'];
const BALLS_PER_OVER = 6;

// Which bucket a number of runs in one over falls into.
export function bucketOf(runs) {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

// 10 for the right bucket, 3 for the bucket next to it, otherwise 0.
export function pointsFor(bucket, overRuns) {
  const picked = BUCKETS.indexOf(bucket);
  const actual = BUCKETS.indexOf(bucketOf(overRuns));
  if (picked === actual) return 10;
  if (Math.abs(picked - actual) === 1) return 3;
  return 0;
}

// The over fans may predict right now: the next one that has NOT started.
// Its first ball (even a wide) locks it. After the last ball of an innings,
// it is over 0 of the next innings, or of the next match.
export function openOver(lastBall) {
  if (!lastBall) return { matchNumber: 1, innings: 1, over: 0 };
  const { matchNumber, innings, over } = lastBall;
  if (lastBall.endOfInnings) {
    return innings === 1 ? { matchNumber, innings: 2, over: 0 } : { matchNumber: matchNumber + 1, innings: 1, over: 0 };
  }
  return { matchNumber, innings, over: over + 1 };
}

// True when this ball finishes its over: the 6th legal ball, or the innings ended mid-over.
export function completesOver(ball) {
  const sixthLegalBall = ball.legal && ball.score.legalBalls % BALLS_PER_OVER === 0;
  return sixthLegalBall || ball.endOfInnings;
}
