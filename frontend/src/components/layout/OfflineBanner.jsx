import useOnlineStatus from '../../hooks/useOnlineStatus.js';

// Shown at the top of every page while the device is offline.
export default function OfflineBanner() {
  const online = useOnlineStatus();
  if (online) return null;
  return (
    <div role="alert" className="bg-amber-400 px-4 py-2 text-center text-sm font-medium text-slate-950">
      You&apos;re offline. Showing the last known score; we&apos;ll catch up on every missed ball when you&apos;re back.
    </div>
  );
}
