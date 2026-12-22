// Shown when there is nothing to display yet (no balls, no messages...).
export default function EmptyState({ icon = '🏟️', title, message, children }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-slate-700 px-6 py-10 text-center">
      <span className="text-3xl" aria-hidden="true">{icon}</span>
      <h2 className="font-semibold text-slate-200">{title}</h2>
      {message && <p className="max-w-sm text-sm text-slate-400">{message}</p>}
      {children && <div className="mt-2">{children}</div>}
    </div>
  );
}
