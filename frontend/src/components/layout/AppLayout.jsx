import { Outlet } from 'react-router-dom';
import Header from './Header.jsx';
import OfflineBanner from './OfflineBanner.jsx';

// Shell shared by every page: skip link, header, and the page content.
export default function AppLayout() {
  return (
    <div className="flex min-h-screen flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-emerald-500 focus:px-3 focus:py-2 focus:text-slate-950"
      >
        Skip to content
      </a>
      <OfflineBanner />
      <Header />
      <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 py-4 sm:py-6">
        <Outlet />
      </main>
    </div>
  );
}
