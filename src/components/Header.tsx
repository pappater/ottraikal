import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';

export type AppView = 'stream' | 'saved';

interface HeaderProps {
  user: User | null;
  authReady: boolean;
  onOpenScribble: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
}

export function Header({
  user,
  authReady,
  onOpenScribble,
  onSignIn,
  onSignOut,
}: HeaderProps) {
  const [isScrolled, setIsScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      setIsScrolled(window.scrollY > 40);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <header
      className={`fixed top-0 inset-x-0 z-40 transition-colors duration-200 ${
        isScrolled
          ? 'pointer-events-none bg-transparent border-transparent'
          : 'pointer-events-auto border-b border-neutral-200/80 dark:border-neutral-800/80 bg-neutral-50/90 dark:bg-[#08080A]/90 backdrop-blur-md'
      }`}
    >
      <div className="max-w-[1440px] mx-auto px-4 sm:px-8 h-14 flex items-center justify-between gap-8">
        {/* Zone 1: Full wordmark at top; oversized bold transparent ஒ when scrolled */}
        <button
          type="button"
          onClick={onOpenScribble}
          title="Open Scribble Studio"
          className={`pointer-events-auto flex items-baseline gap-2 font-display tracking-tight text-neutral-950 dark:text-neutral-50 hover:text-rose-600 dark:hover:text-rose-400 transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-rose-600 ${
            isScrolled ? 'bg-transparent border-transparent pt-2' : ''
          }`}
          aria-label="ஒற்றைக்கல் Ottraikal — open Scribble Studio"
        >
          {isScrolled ? (
            <span className="text-4xl sm:text-5xl font-black leading-none select-none">
              ஒ
            </span>
          ) : (
            <>
              <span className="text-base sm:text-lg font-bold">ஒற்றைக்கல்</span>
              <span className="text-xs sm:text-sm font-medium text-neutral-500 dark:text-neutral-400">
                Ottraikal
              </span>
            </>
          )}
        </button>

        {/* Zone 2: Google Sign In / Account (hidden smoothly on scroll) */}
        <div
          className={`flex items-center shrink-0 transition-all duration-200 ${
            isScrolled
              ? 'opacity-0 -translate-y-2 pointer-events-none'
              : 'opacity-100 translate-y-0'
          }`}
        >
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
