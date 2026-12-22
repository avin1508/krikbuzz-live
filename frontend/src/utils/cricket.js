// Small pure cricket helpers used by the scoreboard and feed.

export const BALLS_PER_OVER = 6;

/** Overs from LEGAL balls only: 62 legal balls -> "10.2". Wides/no-balls never count. */
export function formatOvers(legalBalls) {
  return `${Math.floor(legalBalls / BALLS_PER_OVER)}.${legalBalls % BALLS_PER_OVER}`;
}

/** Runs per over, 2 decimals. */
export function runRate(runs, legalBalls) {
  if (!legalBalls) return '0.00';
  return ((runs * BALLS_PER_OVER) / legalBalls).toFixed(2);
}

/** Runs per 100 balls faced. */
export function strikeRate(runs, balls) {
  if (!balls) return '0.0';
  return ((runs * 100) / balls).toFixed(1);
}

/** Short label for a ball chip: "W", "4", "6", "1wd", "nb+2", "•". */
export function ballLabel(ball) {
  if (ball.wicket) return 'W';
  if (ball.extras?.type === 'wide') return `${ball.extras.runs}wd`;
  if (ball.extras?.type === 'noball') return ball.runs ? `nb+${ball.runs}` : 'nb';
  if (ball.runs === 0) return '•';
  return String(ball.runs);
}

/**
 * "over.ball" notation for the feed, e.g. "10.3".
 * A wide/no-ball shows the number of the ball still to come (it gets re-bowled).
 */
export function overBall(ball) {
  if (!ball.score) return `${ball.over}`;
  const legalInOver = ball.score.legalBalls - ball.over * BALLS_PER_OVER;
  return `${ball.over}.${ball.legal ? legalInOver : legalInOver + 1}`;
}

// ---------------------------------------------------------------------------
// Predictions (M4)
// ---------------------------------------------------------------------------

export const BUCKETS = ['0-5', '6-10', '11+'];

/** Which bucket a number of runs in one over falls into. */
export function bucketOf(runs) {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

/** 10 for the right bucket, 3 for the neighbouring bucket, otherwise 0. */
export function predictionPoints(pickedBucket, overRuns) {
  const picked = BUCKETS.indexOf(pickedBucket);
  const actual = BUCKETS.indexOf(bucketOf(overRuns));
  if (picked === actual) return 10;
  if (Math.abs(picked - actual) === 1) return 3;
  return 0;
}

/**
 * The over fans can predict right now: the next over that has NOT started.
 * After the last ball of an innings, it is over 0 of the next innings (or next match).
 */
export function openOverFor(lastBall) {
  if (!lastBall) return null;
  if (lastBall.endOfInnings) {
    return lastBall.innings === 1
      ? { matchNumber: lastBall.matchNumber, innings: 2, over: 0 }
      : { matchNumber: lastBall.matchNumber + 1, innings: 1, over: 0 };
  }
  return { matchNumber: lastBall.matchNumber, innings: lastBall.innings, over: lastBall.over + 1 };
}

/** Same key on client and (fake) server for "this fan's prediction for this over". */
export function overKey({ matchNumber, innings, over }) {
  return `${matchNumber}-${innings}-${over}`;
}

/** Balls of the over in progress (same innings and over as the latest ball). */
export function currentOverBalls(balls) {
  const last = balls[balls.length - 1];
  if (!last) return [];
  return balls.filter((b) => b.innings === last.innings && b.over === last.over);
}
