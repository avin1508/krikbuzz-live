import { Link } from 'react-router-dom';

function LiveBadge() {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-red-500/15 px-2 py-0.5 text-[11px] font-bold uppercase text-red-400">
      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-500" aria-hidden="true" />
      Live
    </span>
  );
}

// One match in the list. The whole card is a link to the match centre.
export default function MatchCard({ match }) {
  const [home, away] = match.teams;
  const { score } = match;

  return (
    <Link
      to={`/match/${match.id}`}
      aria-label={`${match.title}, ${match.status}. ${score.battingTeam} ${score.runs} for ${score.wickets} after ${score.overs} overs. Open match centre.`}
      className="block rounded-xl border border-slate-800 bg-slate-900/60 p-4 transition hover:border-emerald-500/50 hover:bg-slate-900"
    >
      <div className="flex items-center justify-between">
        {match.status === 'live' ? <LiveBadge /> : <span className="text-xs uppercase text-slate-400">{match.status}</span>}
        <span className="text-xs text-slate-400">T20</span>
      </div>

      <div className="mt-3 space-y-1.5">
        {[home, away].map((team) => {
          const batting = team.code === score.battingTeam;
          return (
            <div key={team.code} className="flex items-center justify-between">
              <span className={batting ? 'font-semibold' : 'text-slate-400'}>
                <span className="mr-2 inline-block w-10 font-mono text-xs text-slate-400">{team.code}</span>
                {team.name}
              </span>
              {batting && (
                <span className="font-mono font-semibold">
                  {score.runs}/{score.wickets} <span className="text-xs font-normal text-slate-400">({score.overs})</span>
                </span>
              )}
            </div>
          );
        })}
      </div>

      <p className="mt-3 text-sm font-medium text-emerald-400">Open match centre →</p>
    </Link>
  );
}
