import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import BallChip from './BallChip.jsx';
import ConnectionBadge from './ConnectionBadge.jsx';
import InningsSummaryCard from './InningsSummaryCard.jsx';
import EmptyState from '../ui/EmptyState.jsx';
import Skeleton from '../ui/Skeleton.jsx';
import { overBall } from '../../utils/cricket.js';
import { simulateNetworkDrop } from '../../hooks/useLiveMatch.js';

function FeedItem({ ball }) {
  const highlight = ball.wicket
    ? 'border-l-red-500 bg-red-500/5'
    : ball.runs >= 4
      ? 'border-l-sky-500 bg-sky-500/5'
      : 'border-l-transparent';

  return (
    <li className={`flex gap-3 border-b border-l-2 border-b-slate-800 px-3 py-3 ${highlight}`}>
      <BallChip ball={ball} />
      <div className="min-w-0 flex-1">
        <p className="text-xs text-slate-400">
          <span className="font-mono font-semibold text-slate-300">{overBall(ball)}</span> · {ball.bowler} to {ball.batter}
        </p>
        {ball.commentary ? (
          <p className="mt-1 text-sm">{ball.commentary}</p>
        ) : (
          // Commentary arrives a moment after the ball; the ball is never held back for it.
          <div className="mt-2 space-y-1.5">
            <span className="sr-only">Commentary on the way</span>
            <Skeleton className="h-3 w-11/12" />
            <Skeleton className="h-3 w-2/3" />
          </div>
        )}
        {ball.endOfInnings && (
          <p className="mt-2 text-xs font-semibold uppercase text-amber-300">
            End of innings{ball.result ? ` · ${ball.result}` : ''}
          </p>
        )}
      </div>
    </li>
  );
}

export default function LiveFeed() {
  const { balls, summaries, connection, notice } = useSelector((state) => state.match);
  const [visibleNotice, setVisibleNotice] = useState(null);

  // Show the "caught up" message for 4 seconds.
  useEffect(() => {
    if (!notice) return undefined;
    setVisibleNotice(notice.text);
    const timer = setTimeout(() => setVisibleNotice(null), 4000);
    return () => clearTimeout(timer);
  }, [notice]);

  const newestFirst = [...balls].reverse();

  return (
    <section aria-labelledby="feed-title" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="feed-title" className="font-semibold">Ball by ball</h2>
        <div className="flex items-center gap-2">
          {/* Demo button: drops the real connection for 6 s, then the missed balls are replayed in order. */}
          <button
            type="button"
            onClick={() => simulateNetworkDrop(6000)}
            className="rounded-md border border-dashed border-slate-600 px-2 py-1 text-xs text-slate-400 hover:bg-slate-800"
          >
            Test reconnect
          </button>
          <ConnectionBadge status={connection} />
        </div>
      </div>

      {visibleNotice && (
        <p role="status" className="rounded-lg bg-emerald-400/10 px-3 py-2 text-sm text-emerald-300">
          {visibleNotice}
        </p>
      )}

      {summaries.map((s) => (
        <InningsSummaryCard key={`${s.innings}-${s.teamCode}-${s.score.runs}`} summary={s} />
      ))}

      {newestFirst.length ? (
        <ol aria-label="Deliveries, newest first" className="overflow-hidden rounded-xl border border-slate-800">
          {newestFirst.map((ball) => (
            <FeedItem key={ball.seq} ball={ball} />
          ))}
        </ol>
      ) : (
        <EmptyState title="No balls yet" message="The first ball will appear here as soon as it is bowled." />
      )}
    </section>
  );
}
