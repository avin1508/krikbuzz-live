import BallChip from './BallChip.jsx';
import { formatOvers, runRate, strikeRate, currentOverBalls, BALLS_PER_OVER } from '../../utils/cricket.js';

function Stat({ label, value }) {
  return (
    <div className="flex flex-col">
      <dt className="text-[11px] uppercase tracking-wide text-slate-400">{label}</dt>
      <dd className="font-mono text-sm font-semibold">{value}</dd>
    </div>
  );
}

// Top summary: big score, run rates and the chase equation. Sticky on mobile.
function ScoreSummary({ sb }) {
  const overs = formatOvers(sb.legalBalls);
  const chasing = sb.innings === 2 && sb.target;
  const runsNeeded = chasing ? Math.max(0, sb.target - sb.runs) : 0;
  const ballsLeft = sb.oversPerInnings * BALLS_PER_OVER - sb.legalBalls;

  return (
    <div className="sticky top-14 z-30 -mx-4 border-b border-slate-800 bg-slate-950/95 px-4 py-3 backdrop-blur lg:static lg:mx-0 lg:rounded-t-xl lg:border lg:bg-slate-900/60">
      <div className="flex items-center justify-between text-xs text-slate-400">
        <span>
          {sb.innings === 1 ? '1st' : '2nd'} innings · {sb.battingTeam.name}
        </span>
        {sb.firstInnings && (
          <span className="font-mono">
            {sb.firstInnings.teamCode} {sb.firstInnings.runs}/{sb.firstInnings.wickets} ({formatOvers(sb.firstInnings.legalBalls)})
          </span>
        )}
      </div>

      {/* Not a live region on purpose: KeyMomentAnnouncer reads out only wickets and boundaries. */}
      <p className="mt-1 flex items-baseline gap-2">
        <span className="font-mono text-sm text-slate-400">{sb.battingTeam.code}</span>
        <span className="font-mono text-4xl font-extrabold tracking-tight">
          {sb.runs}/{sb.wickets}
        </span>
        <span className="font-mono text-sm text-slate-400">({overs} ov)</span>
      </p>

      <dl className="mt-2 flex flex-wrap gap-x-6 gap-y-1">
        <Stat label="CRR" value={runRate(sb.runs, sb.legalBalls)} />
        {chasing && <Stat label="Target" value={sb.target} />}
        {chasing && <Stat label="RRR" value={runRate(runsNeeded, ballsLeft)} />}
        <Stat label="Extras" value={sb.extras} />
      </dl>

      {chasing && (
        <p className="mt-2 text-sm font-medium text-emerald-300">
          {sb.battingTeam.name} need {runsNeeded} runs off {ballsLeft} balls
        </p>
      )}
    </div>
  );
}

function BattersTable({ batters }) {
  return (
    <table className="w-full text-sm">
      <caption className="sr-only">Batters at the crease</caption>
      <thead>
        <tr className="text-left text-[11px] uppercase text-slate-400">
          <th scope="col" className="py-1 font-medium">Batter</th>
          <th scope="col" className="py-1 text-right font-medium">R</th>
          <th scope="col" className="py-1 text-right font-medium">B</th>
          <th scope="col" className="py-1 text-right font-medium">4s</th>
          <th scope="col" className="py-1 text-right font-medium">6s</th>
          <th scope="col" className="py-1 text-right font-medium">SR</th>
        </tr>
      </thead>
      <tbody className="font-mono">
        {batters.map((b) => (
          <tr key={b.name} className="border-t border-slate-800">
            <th scope="row" className="py-1.5 text-left font-sans font-medium">
              {b.name}
              {b.onStrike && (
                <span className="ml-1 text-emerald-400" aria-label="on strike">
                  *
                </span>
              )}
            </th>
            <td className="py-1.5 text-right font-semibold">{b.runs}</td>
            <td className="py-1.5 text-right text-slate-400">{b.balls}</td>
            <td className="py-1.5 text-right text-slate-400">{b.fours}</td>
            <td className="py-1.5 text-right text-slate-400">{b.sixes}</td>
            <td className="py-1.5 text-right text-slate-400">{strikeRate(b.runs, b.balls)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function BowlerTable({ bowler }) {
  return (
    <table className="w-full text-sm">
      <caption className="sr-only">Current bowler</caption>
      <thead>
        <tr className="text-left text-[11px] uppercase text-slate-400">
          <th scope="col" className="py-1 font-medium">Bowler</th>
          <th scope="col" className="py-1 text-right font-medium">O</th>
          <th scope="col" className="py-1 text-right font-medium">R</th>
          <th scope="col" className="py-1 text-right font-medium">W</th>
          <th scope="col" className="py-1 text-right font-medium">Econ</th>
        </tr>
      </thead>
      <tbody className="font-mono">
        <tr className="border-t border-slate-800">
          <th scope="row" className="py-1.5 text-left font-sans font-medium">{bowler.name}</th>
          <td className="py-1.5 text-right text-slate-400">{formatOvers(bowler.legalBalls)}</td>
          <td className="py-1.5 text-right text-slate-400">{bowler.runs}</td>
          <td className="py-1.5 text-right font-semibold">{bowler.wickets}</td>
          <td className="py-1.5 text-right text-slate-400">{runRate(bowler.runs, bowler.legalBalls)}</td>
        </tr>
      </tbody>
    </table>
  );
}

export default function Scoreboard({ scoreboard, balls }) {
  const thisOver = currentOverBalls(balls);

  return (
    <section aria-label="Scoreboard">
      <ScoreSummary sb={scoreboard} />

      <div className="space-y-4 border-slate-800 py-4 lg:rounded-b-xl lg:border lg:border-t-0 lg:bg-slate-900/40 lg:px-4">
        <BattersTable batters={scoreboard.batters} />
        {scoreboard.bowler && <BowlerTable bowler={scoreboard.bowler} />}

        <div>
          <h3 className="mb-2 text-[11px] uppercase tracking-wide text-slate-400">This over</h3>
          {thisOver.length ? (
            <ol className="flex flex-wrap gap-1.5" aria-label="Deliveries this over">
              {thisOver.map((ball) => (
                <li key={ball.seq}>
                  <BallChip ball={ball} />
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-slate-400">New over about to start.</p>
          )}
        </div>
      </div>
    </section>
  );
}
