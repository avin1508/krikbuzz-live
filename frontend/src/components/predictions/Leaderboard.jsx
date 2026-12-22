import { useSelector, useDispatch } from 'react-redux';
import Skeleton from '../ui/Skeleton.jsx';
import EmptyState from '../ui/EmptyState.jsx';
import ErrorState from '../ui/ErrorState.jsx';
import { loadLeaderboard } from '../../store/predictionsSlice.js';

const MEDALS = { 1: '🥇', 2: '🥈', 3: '🥉' };

// Live leaderboard: loaded once, then updated by WebSocket after every over.
export default function Leaderboard({ matchId }) {
  const dispatch = useDispatch();
  const user = useSelector((state) => state.auth.user);
  const { leaderboard, leaderboardStatus } = useSelector((state) => state.predictions);

  if (leaderboardStatus === 'idle' || leaderboardStatus === 'loading') {
    return (
      <div className="space-y-2" aria-busy="true">
        <span className="sr-only" role="status">Loading leaderboard…</span>
        {[1, 2, 3, 4].map((n) => (
          <Skeleton key={n} className="h-11 w-full" />
        ))}
      </div>
    );
  }

  if (leaderboardStatus === 'error') {
    return <ErrorState message="Couldn't load the leaderboard." onRetry={() => dispatch(loadLeaderboard(matchId))} />;
  }

  if (!leaderboard.length) {
    return <EmptyState icon="🏆" title="No points yet" message="Points appear after the first predicted over is scored." />;
  }

  const meOnBoard = user && leaderboard.some((row) => row.userId === user.id);

  return (
    <section aria-labelledby="leaderboard-title">
      <div className="mb-2 flex items-center justify-between">
        <h2 id="leaderboard-title" className="font-semibold">Leaderboard</h2>
        <span className="text-xs text-slate-400">Updates after every over</span>
      </div>

      <ol className="divide-y divide-slate-800 overflow-hidden rounded-xl border border-slate-800">
        {leaderboard.map((row) => {
          const isMe = user && row.userId === user.id;
          return (
            <li
              key={row.userId}
              aria-current={isMe ? 'true' : undefined}
              className={`flex items-center gap-3 px-3 py-2.5 ${isMe ? 'bg-emerald-400/10' : ''}`}
            >
              <span className="w-8 text-center font-mono text-sm text-slate-400">
                {MEDALS[row.rank] || `#${row.rank}`}
              </span>
              <span className="flex-1 truncate">
                {row.name}
                {isMe && (
                  <span className="ml-2 rounded-full bg-emerald-400/20 px-1.5 py-0.5 text-[10px] font-bold uppercase text-emerald-300">
                    You
                  </span>
                )}
              </span>
              <span className="font-mono font-semibold">{row.points}</span>
            </li>
          );
        })}
      </ol>

      {user && !meOnBoard && (
        <p className="mt-3 text-center text-sm text-slate-400">Make a prediction to join the leaderboard.</p>
      )}
    </section>
  );
}
