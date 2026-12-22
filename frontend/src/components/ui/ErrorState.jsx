// Shown when something failed. role="alert" makes screen readers announce it.
export default function ErrorState({ title = 'Something went wrong', message, onRetry }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-2 rounded-xl border border-red-900/60 bg-red-950/30 px-6 py-8 text-center">
      <span className="text-3xl" aria-hidden="true">⚠️</span>
      <h2 className="font-semibold text-red-200">{title}</h2>
      {message && <p className="max-w-sm text-sm text-red-300/80">{message}</p>}
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-2 rounded-lg border border-red-700 px-4 py-1.5 text-sm font-medium text-red-100 hover:bg-red-900/40"
        >
          Try again
        </button>
      )}
    </div>
  );
}
