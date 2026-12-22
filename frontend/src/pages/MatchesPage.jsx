import useDocumentTitle from '../hooks/useDocumentTitle.js';
import { useCallback, useEffect, useState } from 'react';
import { fetchMatches } from '../api/matches.js';
import MatchCard from '../components/MatchCard.jsx';
import Skeleton from '../components/ui/Skeleton.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import ErrorState from '../components/ui/ErrorState.jsx';

function MatchCardSkeleton() {
  return (
    <div className="space-y-3 rounded-xl border border-slate-800 p-4">
      <Skeleton className="h-4 w-14" />
      <Skeleton className="h-5 w-3/4" />
      <Skeleton className="h-5 w-2/3" />
    </div>
  );
}

export default function MatchesPage() {
  useDocumentTitle('Matches');
  // Matches are only used on this page, so plain component state is enough (no Redux).
  const [matches, setMatches] = useState([]);
  const [status, setStatus] = useState('loading'); // loading | success | error

  const load = useCallback(async () => {
    setStatus('loading');
    try {
      const data = await fetchMatches();
      setMatches(data.matches);
      setStatus('success');
    } catch {
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <section aria-labelledby="matches-title" aria-busy={status === 'loading'}>
      <h1 id="matches-title" className="text-xl font-bold">Matches</h1>
      <p className="mt-1 text-sm text-slate-400">Live scores, ball by ball.</p>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {status === 'loading' && (
          <>
            <span className="sr-only" role="status">Loading matches…</span>
            <MatchCardSkeleton />
            <MatchCardSkeleton />
          </>
        )}

        {status === 'success' && matches.map((match) => <MatchCard key={match.id} match={match} />)}
      </div>

      {status === 'success' && matches.length === 0 && (
        <EmptyState title="No matches right now" message="Check back soon for the next live match." />
      )}

      {status === 'error' && <ErrorState message="Couldn't load matches." onRetry={load} />}
    </section>
  );
}
