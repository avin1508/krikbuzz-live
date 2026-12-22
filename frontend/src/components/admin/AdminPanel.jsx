import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { simulate } from '../../api/admin.js';
import EmptyState from '../ui/EmptyState.jsx';
import ErrorState from '../ui/ErrorState.jsx';
import Spinner from '../ui/Spinner.jsx';

const SPEEDS = [
  { ms: 3000, label: '1 ball / 3s' },
  { ms: 1500, label: '1 ball / 1.5s' },
  { ms: 1000, label: '1 ball / 1s' },
];

function Stat({ label, value }) {
  return (
    <div className="rounded-lg bg-slate-900 p-3">
      <dt className="text-[11px] uppercase text-slate-400">{label}</dt>
      <dd className="font-mono text-lg font-semibold">{value}</dd>
    </div>
  );
}

// Simulator controls. Hidden from fans, and the server rejects non-admins with 403 anyway.
export default function AdminPanel({ matchId }) {
  const user = useSelector((state) => state.auth.user);
  const [sim, setSim] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function run(body) {
    setBusy(true);
    setError(null);
    try {
      const data = await simulate(matchId, user, body);
      setSim(data.simulator);
    } catch (err) {
      setError({ status: err.status, message: err.message });
    } finally {
      setBusy(false);
    }
  }

  // Load the current simulator status once when an admin opens the panel.
  useEffect(() => {
    if (user?.role === 'admin') run({ action: 'status' });
  }, [user?.role]);

  if (user?.role !== 'admin') {
    return <EmptyState icon="🔒" title="Admins only" message="You need an admin account to control the simulator." />;
  }
  if (error?.status === 403) return <ErrorState title="Not allowed" message={error.message} />;
  if (!sim) return error ? <ErrorState message={error.message} onRetry={() => run({ action: 'status' })} /> : <Spinner label="Loading simulator" />;

  return (
    <section aria-labelledby="admin-title" className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 id="admin-title" className="font-semibold">Simulator</h2>
        <span
          className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
            sim.paused ? 'bg-amber-400/15 text-amber-300' : 'bg-emerald-400/15 text-emerald-300'
          }`}
        >
          {sim.paused ? 'Paused' : 'Running'}
        </span>
      </div>

      <dl className="grid grid-cols-3 gap-2">
        <Stat label="Last seq" value={sim.lastSeq} />
        <Stat label="Interval" value={`${sim.intervalMs / 1000}s`} />
        <Stat label="Sockets" value={sim.connections} />
      </dl>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => run({ action: sim.paused ? 'resume' : 'pause' })}
          className="rounded-lg border border-slate-700 py-2 text-sm font-medium hover:bg-slate-800 disabled:opacity-50"
        >
          {sim.paused ? '▶ Resume' : '⏸ Pause'}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => run({ action: 'next' })}
          className="rounded-lg border border-slate-700 py-2 text-sm font-medium hover:bg-slate-800 disabled:opacity-50"
        >
          ⏭ Bowl next ball
        </button>
      </div>

      <fieldset>
        <legend className="mb-2 text-sm text-slate-300">Speed (never slower than 1 ball / 3s)</legend>
        <div className="grid grid-cols-3 gap-2">
          {SPEEDS.map((s) => (
            <button
              key={s.ms}
              type="button"
              disabled={busy}
              aria-pressed={sim.intervalMs === s.ms}
              onClick={() => run({ action: 'speed', intervalMs: s.ms })}
              className={`rounded-lg border py-2 text-xs font-medium disabled:opacity-50 ${
                sim.intervalMs === s.ms ? 'border-emerald-400 bg-emerald-400/10' : 'border-slate-700 hover:bg-slate-800'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </fieldset>

      {error && error.status !== 403 && (
        <p role="alert" className="text-sm text-red-400">
          {error.message}
        </p>
      )}
    </section>
  );
}
