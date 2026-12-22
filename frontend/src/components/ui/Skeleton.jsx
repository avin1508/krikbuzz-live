// Grey placeholder block shown while content loads. Size it with className.
export default function Skeleton({ className = 'h-4 w-full' }) {
  return <div aria-hidden="true" className={`animate-pulse rounded-md bg-slate-800 ${className}`} />;
}
