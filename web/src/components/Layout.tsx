import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink } from 'react-router-dom';
import {
  BarChart3,
  LayoutDashboard,
  Moon,
  Newspaper,
  Search,
  Settings,
  Sparkles,
  Star,
  Sun,
} from 'lucide-react';
import { useHealth } from '../api/hooks';
import { cn, timeAgo } from '../lib/format';
import { useTheme } from '../lib/storage';
import { HeaderSearchBox, SearchPalette } from './SearchPalette';
import { TradeAlertBell } from './TradeAlertBell';

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', short: 'Home', icon: LayoutDashboard, end: true },
  { to: '/markets', label: 'Markets', short: 'Markets', icon: BarChart3 },
  { to: '/signals', label: 'AI Signals', short: 'Signals', icon: Sparkles },
  { to: '/news', label: 'News', short: 'News', icon: Newspaper },
  { to: '/watchlist', label: 'Watchlist', short: 'Watch', icon: Star },
  { to: '/settings', label: 'Settings', short: 'Settings', icon: Settings },
];

const MOBILE_TABS = NAV_ITEMS.slice(0, 5);

export function Layout({ children }: { children: ReactNode }) {
  const { isDark, toggleTheme } = useTheme();
  const { data: health, isError: healthErr } = useHealth();
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="min-h-dvh flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-60 lg:shrink-0 lg:flex-col lg:fixed lg:inset-y-0 lg:left-0 z-30 border-r border-slate-200/80 bg-white/85 backdrop-blur-xl dark:border-slate-800/80 dark:bg-navy-900/90">
        <div className="flex h-16 items-center gap-3 px-5 border-b border-slate-200/70 dark:border-slate-800/70">
          <Link to="/" className="flex items-center gap-2.5">
            <img src="./favicon.svg" alt="NEPSE AI" className="h-9 w-9 rounded-xl shadow-md shadow-sky-500/20" />
            <div>
              <div className="text-base font-extrabold tracking-tight text-slate-900 dark:text-white leading-none">
                NEPSE <span className="text-sky-500">AI</span>
              </div>
              <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400 mt-0.5">
                Nepal Stock Intelligence
              </div>
            </div>
          </Link>
        </div>

        <nav className="flex-1 space-y-1 p-3 overflow-y-auto">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-all',
                  isActive
                    ? 'bg-gradient-to-r from-sky-500/15 to-emerald-500/10 text-sky-600 ring-1 ring-sky-500/25 dark:text-sky-400'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100',
                )
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="p-3 border-t border-slate-200/70 dark:border-slate-800/70">
          <div className="rounded-xl bg-slate-100/80 p-3 dark:bg-slate-800/50">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-500 dark:text-slate-400">NEPSE Status</span>
              {health ? (
                <span
                  className={cn(
                    'inline-flex items-center gap-1.5 font-semibold',
                    health.marketOpen ? 'text-emerald-500' : 'text-slate-500 dark:text-slate-400',
                  )}
                >
                  <span
                    className={cn(
                      'h-2 w-2 rounded-full',
                      health.marketOpen ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400',
                    )}
                  />
                  {health.marketOpen ? 'Open' : 'Closed'}
                </span>
              ) : healthErr ? (
                <span className="text-red-500 font-semibold">Offline</span>
              ) : (
                <span className="text-slate-400">…</span>
              )}
            </div>
            {health && (
              <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <span>{health.stocksTracked} stocks</span>
                <span>Updated {timeAgo(health.lastMarketUpdate)}</span>
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-60">
        {/* Top Header */}
        <header className="sticky top-0 z-20 safe-top border-b border-slate-200/80 bg-white/85 backdrop-blur-xl dark:border-slate-800/80 dark:bg-navy-900/85">
          <div className="mx-auto flex h-14 max-w-7xl items-center gap-2.5 px-3 sm:h-16 sm:gap-4 sm:px-6">
            {/* Mobile Brand */}
            <Link to="/" className="flex items-center gap-2 shrink-0 lg:hidden">
              <img src="./favicon.svg" alt="NEPSE AI" className="h-8 w-8 rounded-lg" />
              <span className="text-sm font-extrabold tracking-tight text-slate-900 dark:text-white hidden xs:inline sm:inline">
                NEPSE <span className="text-sky-500">AI</span>
              </span>
            </Link>

            {/* Desktop inline search box */}
            <div className="hidden sm:flex flex-1 min-w-0">
              <HeaderSearchBox onOpenPalette={() => setPaletteOpen(true)} />
            </div>

            {/* Mobile search trigger */}
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="flex flex-1 items-center gap-2 rounded-xl border border-slate-200 bg-slate-100/80 px-3 py-2 text-xs text-slate-500 sm:hidden dark:border-slate-800 dark:bg-slate-900/90 dark:text-slate-400 cursor-pointer"
            >
              <Search className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Search stock...</span>
            </button>

            {/* Right Status & Actions */}
            <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
              {/* Market Open/Closed Pill */}
              <div
                title={
                  health
                    ? `Market ${health.marketOpen ? 'Open' : 'Closed'} · Updated ${timeAgo(health.lastMarketUpdate)}`
                    : healthErr
                      ? 'API unreachable'
                      : 'Connecting...'
                }
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold',
                  health?.marketOpen
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                    : healthErr
                      ? 'border-red-500/30 bg-red-500/10 text-red-500'
                      : 'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700/80 dark:bg-slate-800/80 dark:text-slate-300',
                )}
              >
                <span
                  className={cn(
                    'h-1.5 w-1.5 rounded-full',
                    health?.marketOpen
                      ? 'bg-emerald-500 animate-pulse'
                      : healthErr
                        ? 'bg-red-500'
                        : 'bg-slate-400',
                  )}
                />
                <span>{healthErr ? 'Offline' : health ? (health.marketOpen ? 'Open' : 'Closed') : '…'}</span>
                {health?.lastMarketUpdate && (
                  <span className="hidden md:inline text-[10px] font-normal opacity-75">
                    · {timeAgo(health.lastMarketUpdate)}
                  </span>
                )}
              </div>

              {/* Trade Alert Bell & Watchlist Monitor */}
              <TradeAlertBell />

              {/* Theme toggle */}
              <button
                type="button"
                onClick={toggleTheme}
                aria-label="Toggle theme"
                title={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
              >
                {isDark ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4 text-slate-700" />}
              </button>

              {/* Mobile Settings quick link */}
              <Link
                to="/settings"
                aria-label="Settings"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 lg:hidden dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <Settings className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </header>

        {/* Page Content */}
        <main className="mx-auto w-full max-w-7xl flex-1 px-3 py-4 pb-24 sm:px-6 sm:py-6 lg:pb-10">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Tab Bar */}
      <nav className="fixed inset-x-0 bottom-0 z-30 safe-bottom border-t border-slate-200/80 bg-white/95 backdrop-blur-xl lg:hidden dark:border-slate-800/80 dark:bg-navy-900/95">
        <div className="grid grid-cols-5 h-15">
          {MOBILE_TABS.map(({ to, short, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                cn(
                  'flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition-colors',
                  isActive
                    ? 'text-sky-600 dark:text-sky-400'
                    : 'text-slate-500 dark:text-slate-400',
                )
              }
            >
              {({ isActive }) => (
                <>
                  <div
                    className={cn(
                      'flex h-7 w-11 items-center justify-center rounded-full transition-colors',
                      isActive && 'bg-sky-500/15',
                    )}
                  >
                    <Icon className="h-4 w-4" />
                  </div>
                  <span>{short}</span>
                </>
              )}
            </NavLink>
          ))}
        </div>
      </nav>

      <SearchPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}
