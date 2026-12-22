import { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useLocation } from 'react-router-dom';
import EmptyState from '../ui/EmptyState.jsx';
import { makePrediction, clearSubmitError } from '../../store/predictionsSlice.js';
import { BUCKETS, BALLS_PER_OVER, openOverFor, overKey, bucketOf } from '../../utils/cricket.js';

const BUCKET_HINT = { '0-5': 'Tight over', '6-10': 'Steady', '11+': 'Big over' };

function PointsBadge({ points }) {
  const style = points === 10 ? 'bg-emerald-500 text-slate-950' : points === 3 ? 'bg-amber-400 text-slate-950' : 'bg-slate-700 text-slate-300';
  return <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${style}`}>+{points}</span>;
}

// Pick a bucket for the next over. Native radios = keyboard + screen reader support for free.
function PredictForm({ open, matchId }) {
  const dispatch = useDispatch();
  const { submitting, submitError } = useSelector((state) => state.predictions);
  const [bucket, setBucket] = useState(null);
  const key = overKey(open);

  // A new over opened: reset the form.
  useEffect(() => {
    setBucket(null);
    dispatch(clearSubmitError());
  }, [key, dispatch]);

  function onSubmit(e) {
    e.preventDefault();
    if (!bucket) return;
    dispatch(makePrediction({ matchId, innings: open.innings, over: open.over, bucket }));
  }

  return (
    <form onSubmit={onSubmit}>
      <fieldset>
        <legend className="mb-3 text-sm text-slate-300">How many runs will be scored in Over {open.over + 1}?</legend>
        <div className="grid grid-cols-3 gap-2">
          {BUCKETS.map((b) => (
            <label key={b} className="cursor-pointer">
              <input
                type="radio"
                name="bucket"
                value={b}
                checked={bucket === b}
                onChange={() => setBucket(b)}
                className="peer sr-only"
              />
              <span className="flex flex-col items-center rounded-xl border-2 border-slate-700 px-2 py-3 transition hover:border-slate-500 peer-checked:border-emerald-400 peer-checked:bg-emerald-400/10 peer-focus-visible:outline-2 peer-focus-visible:outline-emerald-400">
                <span className="font-mono text-xl font-bold">{b}</span>
                <span className="text-[11px] text-slate-400">{BUCKET_HINT[b]}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {submitError && (
        <p role="alert" className="mt-3 rounded-lg border border-red-900/60 bg-red-950/40 px-3 py-2 text-sm text-red-300">
          {submitError}
        </p>
      )}

      <button
        type="submit"
        disabled={!bucket || submitting}
        className="mt-3 w-full rounded-lg bg-emerald-500 py-2.5 font-semibold text-slate-950 hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {submitting ? 'Locking in…' : bucket ? `Lock in ${bucket}` : 'Pick a bucket'}
      </button>
    </form>
  );
}

export default function PredictionPanel() {
  const location = useLocation();
  const user = useSelector((state) => state.auth.user);
  const { match, balls } = useSelector((state) => state.match);
  const mine = useSelector((state) => state.predictions.mine);

  if (!user) {
    return (
      <EmptyState icon="🎯" title="Log in to predict" message="Guess the runs in the next over and climb the leaderboard.">
        <Link
          to="/login"
          state={{ from: location.pathname }}
          className="rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400"
        >
          Log in
        </Link>
      </EmptyState>
    );
  }

  const last = balls[balls.length - 1];
  const open = openOverFor(last);
  if (!open) return <EmptyState title="Waiting for the first ball" message="Predictions open once the match starts." />;

  const myOpen = mine[overKey(open)];

  // The over being bowled right now (if it isn't finished yet).
  const legalInOver = last.score.legalBalls - last.over * BALLS_PER_OVER;
  const overRunning = !last.endOfInnings && legalInOver < BALLS_PER_OVER;
  const runningKey = { matchNumber: last.matchNumber, innings: last.innings, over: last.over };
  const runsSoFar = balls
    .filter((b) => overKey(b) === overKey(runningKey))
    .reduce((sum, b) => sum + b.runs + (b.extras?.runs || 0), 0);
  const myRunning = mine[overKey(runningKey)];

  const results = Object.values(mine)
    .filter((p) => p.status === 'scored')
    .sort((a, b) => b.matchNumber - a.matchNumber || b.innings - a.innings || b.over - a.over);
  const total = results.reduce((sum, p) => sum + p.points, 0);

  return (
    <div className="space-y-4">
      {/* Next over: open for predictions */}
      <section aria-labelledby="next-over-title" className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 id="next-over-title" className="font-semibold">
            Over {open.over + 1} <span className="text-sm font-normal text-slate-400">· innings {open.innings}</span>
          </h2>
          <span className="text-xs text-slate-400">
            {overRunning
              ? `Closes in ${BALLS_PER_OVER - legalInOver} ball${BALLS_PER_OVER - legalInOver === 1 ? '' : 's'}`
              : 'Closes at the next ball'}
          </span>
        </div>

        {myOpen ? (
          <p className="rounded-lg bg-emerald-400/10 px-3 py-3 text-sm text-emerald-200">
            ✅ You picked <strong className="font-mono">{myOpen.bucket}</strong>. It locks when the first ball of Over{' '}
            {open.over + 1} is bowled.
          </p>
        ) : (
          <PredictForm open={open} matchId={match.id} />
        )}
      </section>

      {/* Over in progress: locked */}
      {overRunning && (
        <section aria-label="Over in progress" className="rounded-xl border border-slate-800 p-4">
          <p className="text-sm">
            <span className="font-semibold">Over {last.over + 1} in progress</span>
            <span className="text-slate-400">
              {' '}
              · {runsSoFar} run{runsSoFar === 1 ? '' : 's'} so far ({bucketOf(runsSoFar)})
            </span>
          </p>
          <p className="mt-1 text-sm text-slate-400">
            {myRunning ? (
              <>
                🔒 Your pick <strong className="font-mono text-slate-200">{myRunning.bucket}</strong> is locked.
              </>
            ) : (
              '🔒 Predictions for this over are closed.'
            )}
          </p>
        </section>
      )}

      <p className="text-xs text-slate-400">Exact bucket +10 · next bucket +3 · otherwise 0. One pick per over.</p>

      {/* My scored predictions */}
      <section aria-labelledby="results-title">
        <div className="mb-2 flex items-center justify-between">
          <h2 id="results-title" className="text-sm font-semibold uppercase text-slate-400">Your results</h2>
          <span className="text-sm font-semibold">{total} pts</span>
        </div>
        {results.length ? (
          <ul className="divide-y divide-slate-800 rounded-xl border border-slate-800">
            {results.map((p) => (
              <li key={overKey(p)} className="flex items-center justify-between px-3 py-2 text-sm">
                <span>
                  Over {p.over + 1} · picked <span className="font-mono">{p.bucket}</span>
                  <span className="text-slate-400"> · {p.runs} runs ({bucketOf(p.runs)})</span>
                </span>
                <PointsBadge points={p.points} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-slate-400">No scored predictions yet. Make a pick and wait for the over to finish.</p>
        )}
      </section>
    </div>
  );
}
