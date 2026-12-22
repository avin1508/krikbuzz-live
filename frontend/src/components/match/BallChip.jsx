import { ballLabel } from '../../utils/cricket.js';

// Coloured circle for one delivery: W red, 6 violet, 4 blue, extras amber, dot grey.
function chipStyle(ball) {
  if (ball.wicket) return 'bg-red-500 text-white';
  if (ball.extras) return 'bg-amber-400/20 text-amber-300 ring-1 ring-amber-400/40';
  if (ball.runs === 6) return 'bg-violet-500 text-white';
  if (ball.runs === 4) return 'bg-sky-500 text-white';
  if (ball.runs === 0) return 'bg-slate-800 text-slate-400';
  return 'bg-slate-700 text-slate-100';
}

function describe(ball) {
  if (ball.wicket) return 'wicket';
  if (ball.extras?.type === 'wide') return `wide, ${ball.extras.runs} run`;
  if (ball.extras?.type === 'noball') return `no-ball${ball.runs ? ` plus ${ball.runs}` : ''}`;
  if (ball.runs === 0) return 'dot ball';
  return `${ball.runs} run${ball.runs === 1 ? '' : 's'}`;
}

export default function BallChip({ ball, size = 'md' }) {
  const dims = size === 'sm' ? 'h-7 min-w-7 text-[11px]' : 'h-9 min-w-9 text-xs';
  return (
    <span
      title={describe(ball)}
      aria-label={describe(ball)}
      className={`inline-flex items-center justify-center rounded-full px-1.5 font-bold ${dims} ${chipStyle(ball)}`}
    >
      {ballLabel(ball)}
    </span>
  );
}
