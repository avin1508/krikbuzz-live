import { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useParams } from 'react-router-dom';
import { loadMatch } from '../store/matchSlice.js';
import useMediaQuery from '../hooks/useMediaQuery.js';
import useLiveMatch from '../hooks/useLiveMatch.js';
import useDocumentTitle from '../hooks/useDocumentTitle.js';
import KeyMomentAnnouncer from '../components/match/KeyMomentAnnouncer.jsx';
import Scoreboard from '../components/match/Scoreboard.jsx';
import LiveFeed from '../components/match/LiveFeed.jsx';
import PredictionPanel from '../components/predictions/PredictionPanel.jsx';
import Leaderboard from '../components/predictions/Leaderboard.jsx';
import { loadLeaderboard } from '../store/predictionsSlice.js';
import ChatPanel from '../components/chat/ChatPanel.jsx';
import AskPanel from '../components/ask/AskPanel.jsx';
import AdminPanel from '../components/admin/AdminPanel.jsx';
import Tabs from '../components/ui/Tabs.jsx';
import Skeleton from '../components/ui/Skeleton.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import ErrorState from '../components/ui/ErrorState.jsx';

const ALL_TABS = [
  { id: 'live', label: 'Live' },
  { id: 'predict', label: 'Predict' },
  { id: 'leaderboard', label: 'Leaderboard' },
  { id: 'chat', label: 'Chat' },
  { id: 'ask', label: 'Ask' },
];
const ADMIN_TAB = { id: 'admin', label: 'Admin' };

function TabPanel({ id, matchId }) {
  if (id === 'live') return <LiveFeed />;
  if (id === 'predict') return <PredictionPanel />;
  if (id === 'leaderboard') return <Leaderboard matchId={matchId} />;
  if (id === 'chat') return <ChatPanel matchId={matchId} />;
  if (id === 'ask') return <AskPanel matchId={matchId} />;
  if (id === 'admin') return <AdminPanel matchId={matchId} />;
  return null;
}

function MatchCentreSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true">
      <span className="sr-only" role="status">Loading match…</span>
      <Skeleton className="h-6 w-2/3" />
      <Skeleton className="h-28 w-full" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-10 w-full" />
    </div>
  );
}

export default function MatchCentrePage() {
  const { id } = useParams();
  const dispatch = useDispatch();
  const { status, error, match, scoreboard, balls } = useSelector((state) => state.match);
  const isAdmin = useSelector((state) => state.auth.user?.role === 'admin');
  const isDesktop = useMediaQuery('(min-width: 1024px)');
  const [activeTab, setActiveTab] = useState('live');

  useEffect(() => {
    dispatch(loadMatch(id));
    dispatch(loadLeaderboard(id));
  }, [dispatch, id]);

  // Open the live stream once the snapshot has loaded (so we know our last seq).
  useLiveMatch(id, status === 'success');

  // Tab title shows the live score, e.g. "CHE 87/3 · Krikbuzz Live".
  useDocumentTitle(
    scoreboard ? `${scoreboard.battingTeam.code} ${scoreboard.runs}/${scoreboard.wickets}` : 'Match centre',
  );

  if (status === 'idle' || status === 'loading') return <MatchCentreSkeleton />;

  if (status === 'notFound') {
    return (
      <EmptyState icon="🔍" title="Match not found" message={`There is no match with id "${id}".`}>
        <Link to="/" className="text-sm font-medium text-emerald-400 hover:underline">
          Back to matches
        </Link>
      </EmptyState>
    );
  }

  if (status === 'error') return <ErrorState message={error} onRetry={() => dispatch(loadMatch(id))} />;

  // On desktop the live feed has its own column, so it is not a tab there.
  // The Admin tab only shows for admins (the server still checks the role).
  let tabs = isDesktop ? ALL_TABS.filter((t) => t.id !== 'live') : ALL_TABS;
  if (isAdmin) tabs = [...tabs, ADMIN_TAB];
  const currentTab = tabs.some((t) => t.id === activeTab) ? activeTab : tabs[0].id;

  return (
    <div>
      <KeyMomentAnnouncer />
      <div className="mb-3 flex items-center gap-2">
        <h1 className="text-lg font-bold sm:text-xl">{match.title}</h1>
        {match.status === 'live' && (
          <span className="rounded-full bg-red-500/15 px-2 py-0.5 text-[11px] font-bold uppercase text-red-400">Live</span>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-6">
          <Scoreboard scoreboard={scoreboard} balls={balls} />
          {isDesktop && <LiveFeed />}
        </div>

        <div className="lg:sticky lg:top-20 lg:self-start">
          <Tabs tabs={tabs} activeId={currentTab} onChange={setActiveTab} label="Match sections">
            <TabPanel id={currentTab} matchId={id} />
          </Tabs>
        </div>
      </div>
    </div>
  );
}
