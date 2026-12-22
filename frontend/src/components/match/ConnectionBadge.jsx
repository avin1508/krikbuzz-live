const STYLES = {
  live: { text: 'Live', dot: 'bg-emerald-400 animate-pulse', box: 'bg-emerald-400/10 text-emerald-300' },
  connecting: { text: 'Connecting…', dot: 'bg-slate-400', box: 'bg-slate-700/50 text-slate-300' },
  reconnecting: { text: 'Reconnecting…', dot: 'bg-amber-400 animate-ping', box: 'bg-amber-400/10 text-amber-300' },
  idle: { text: 'Offline', dot: 'bg-slate-500', box: 'bg-slate-700/50 text-slate-400' },
};

// Shows the state of the live connection. role="status" announces changes politely.
export default function ConnectionBadge({ status }) {
  const s = STYLES[status] || STYLES.idle;
  return (
    <span role="status" className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${s.box}`}>
      <span className={`h-2 w-2 rounded-full ${s.dot}`} aria-hidden="true" />
      {s.text}
    </span>
  );
}
