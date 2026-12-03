import type { User } from 'firebase/auth';

export type AppView = 'stream' | 'saved';

interface HeaderProps {
  activeView: AppView;
  user: User | null;
  authReady: boolean;
  onNavigate: (view: AppView) => void;
  onOpenScribble: () => void;
  onOpenTv: () => void;
  onOpenScraper: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
}

export function Header({
  activeView,
  user,
  authReady,
  onNavigate,
  onOpenScribble,
  onOpenTv,
  onOpenScraper,
  onSignIn,
  onSignOut,
}: HeaderProps) {
  return (
    <header className="fixed top-0 inset-x-0 z-40 border-b border-neutral-200/80 dark:border-neutral-800/80 bg-neutral-50/90 dark:bg-[#08080A]/90 backdrop-blur-md">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-8 h-14 flex items-center justify-between gap-8">
        {/* Zone 1: Floating top-left wordmark — opens Scribble Studio */}
        <button
          type="button"
          onClick={onOpenScribble}
          title="Open Scribble Studio"
          className="flex items-baseline gap-2 font-display tracking-tight text-neutral-950 dark:text-neutral-50 hover:text-rose-600 dark:hover:text-rose-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-rose-600"
          aria-label="ஒற்றைக்கல் Ottraikal — open Scribble Studio"
        >
          <span className="text-base sm:text-lg font-bold">ஒற்றைக்கல்</span>
          <span className="text-xs sm:text-sm font-medium text-neutral-500 dark:text-neutral-400">
            Ottraikal
          </span>
        </button>

        {/* Zone 2: 4 clean single-line text nav links */}
        <nav
          aria-label="Primary"
          className="hidden md:flex items-center gap-7 text-xs font-medium text-neutral-500 dark:text-neutral-400"
        >
          <button
            type="button"
            onClick={() => onNavigate('stream')}
            className={`whitespace-nowrap shrink-0 py-1 border-b transition-colors cursor-pointer ${
              activeView === 'stream'
                ? 'text-neutral-950 dark:text-neutral-50 border-neutral-950 dark:border-neutral-50'
                : 'border-transparent hover:text-neutral-950 dark:hover:text-neutral-100'
            }`}
          >
            Stream
          </button>
          <button
            type="button"
            onClick={onOpenTv}
            className="whitespace-nowrap shrink-0 py-1 border-b border-transparent hover:text-neutral-950 dark:hover:text-neutral-100 transition-colors cursor-pointer"
          >
            TV
          </button>
          {user && (
            <button
              type="button"
              onClick={() => onNavigate('saved')}
              className={`whitespace-nowrap shrink-0 py-1 border-b transition-colors cursor-pointer ${
                activeView === 'saved'
                  ? 'text-neutral-950 dark:text-neutral-50 border-neutral-950 dark:border-neutral-50'
                  : 'border-transparent hover:text-neutral-950 dark:hover:text-neutral-100'
              }`}
            >
              Saved
            </button>
          )}
          <button
            type="button"
            onClick={onOpenScraper}
            className="whitespace-nowrap shrink-0 py-1 border-b border-transparent hover:text-neutral-950 dark:hover:text-neutral-100 transition-colors cursor-pointer"
          >
            Scraper
          </button>
        </nav>

        {/* Zone 3: 1 primary action (Google Sign In / Account) */}
        <div className="flex items-center shrink-0">
          {!authReady ? (
            <span className="text-xs text-neutral-400 whitespace-nowrap shrink-0">
              Loading
            </span>
          ) : user ? (
            <button
              type="button"
              onClick={onSignOut}
              title={user.email ?? 'Signed in'}
              className="px-3.5 py-1.5 text-xs font-medium border border-neutral-300 dark:border-neutral-700 text-neutral-800 dark:text-neutral-200 hover:border-neutral-950 dark:hover:border-white transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer max-w-[160px] truncate"
            >
              Sign out · {user.displayName?.split(' ')[0] || 'Account'}
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              className="px-3.5 py-1.5 text-xs font-medium bg-neutral-950 text-white dark:bg-neutral-100 dark:text-neutral-950 hover:bg-rose-600 dark:hover:bg-rose-600 dark:hover:text-white transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600"
            >
              Sign in with Google
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
