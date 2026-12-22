// Loading indicator. `label` is read out by screen readers.
export default function Spinner({ label = 'Loading' }) {
  return (
    <div role="status" className="flex items-center justify-center gap-3 py-8 text-slate-400">
      <span className="h-6 w-6 animate-spin rounded-full border-2 border-slate-700 border-t-emerald-400" aria-hidden="true" />
      <span className="text-sm">{label}…</span>
    </div>
  );
}
