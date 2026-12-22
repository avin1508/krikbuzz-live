import { formatOvers } from '../../utils/cricket.js';

// AI innings summary with 3 highlights (G2), shown when an innings ends.
export default function InningsSummaryCard({ summary }) {
  const { score } = summary;
  return (
    <article className="rounded-xl border border-violet-500/30 bg-violet-500/5 p-4">
      <header className="flex items-center justify-between gap-2">
        <h3 className="font-semibold">
          Innings {summary.innings} · {summary.teamCode} {score.runs}/{score.wickets}{' '}
          <span className="font-normal text-slate-400">({formatOvers(score.legalBalls)} ov)</span>
        </h3>
        <span className="rounded-full bg-violet-500/15 px-2 py-0.5 text-[11px] font-semibold uppercase text-violet-300">
          AI summary
        </span>
      </header>
      <p className="mt-2 text-sm text-slate-300">{summary.summary}</p>
      <ul className="mt-3 space-y-1.5 text-sm">
        {summary.highlights.map((h) => (
          <li key={h} className="flex gap-2">
            <span className="text-violet-300" aria-hidden="true">★</span>
            <span>{h}</span>
          </li>
        ))}
      </ul>
    </article>
  );
}
