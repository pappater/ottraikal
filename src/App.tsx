import { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Check,
  Copy,
  Download,
  Moon,
  RefreshCw,
  Search,
  Sun,
} from 'lucide-react';
import { Header, type AppView } from './components/Header';
import { LightboxModal } from './components/LightboxModal';
import { MasonryStream } from './components/MasonryStream';
import { PenScribbleWebGL } from './components/PenScribbleWebGL';
import { ScribbleStudio } from './components/ScribbleStudio';
import { TvMode } from './components/TvMode';
import { SEED_ARCHIVE_ITEMS } from './data/seedArchive';
import gistConfig from './config/gist-config.json';
import {
  auth,
  isStreamAdminUser,
  signInWithGoogle,
  signOutUser,
} from './lib/firebase';
import {
  canStoreUrlInStreamCatalog,
  createPlateInFirestore,
  createStreamPlateInFirestore,
  deletePlateFromFirestore,
  deleteStreamPlateFromFirestore,
  subscribeStreamPlates,
  subscribeUserPlates,
  updatePlateSavedInFirestore,
} from './lib/firestoreVault';
import {
  canonicalMediaKey,
  isDisallowedSourcePlate,
  isIrritatingOrSpamAsset,
  isMatchboxPlate,
  normalizedTitleKey,
} from './services/scraper';
import type { ArchiveItem, MediaKind } from './types/archive';

const THEME_KEY = 'monolith_theme_v1';

type MediaFilter = 'all' | MediaKind | 'matchbox';

const TAB_TO_SEGMENT: Record<MediaFilter, string> = {
  all: '',
  still: 'stills',
  motion: 'motion',
  figure: 'figures',
  matchbox: 'matchbox',
};

function getAppBasePath(): string {
  if (typeof window === 'undefined') return '';
  if (window.location.hostname.endsWith('.github.io')) {
    const first = window.location.pathname.split('/').filter(Boolean)[0];
    return first ? `/${first}` : '';
  }
  return '';
}

function getRouteSegment(pathname: string): string {
  const base = getAppBasePath();
  let rel = pathname;
  if (base && rel.toLowerCase().startsWith(base.toLowerCase())) {
    rel = rel.slice(base.length);
  }
  return rel.replace(/^\/+|\/+$/g, '').toLowerCase();
}

function parseMediaFilterFromUrl(pathname: string, search: string): MediaFilter {
  const seg = getRouteSegment(pathname);
  if (seg === 'still' || seg === 'stills') return 'still';
  if (seg === 'motion' || seg === 'gif' || seg === 'gifs') return 'motion';
  if (seg === 'figure' || seg === 'figures') return 'figure';
  if (seg === 'matchbox' || seg === 'the-matchbox' || seg === 'matchboxes') {
    return 'matchbox';
  }
  // Gracefully support legacy ?tab= links
  const params = new URLSearchParams(search);
  const raw = (params.get('tab') || '').trim().toLowerCase();
  if (raw === 'still' || raw === 'stills') return 'still';
  if (raw === 'motion' || raw === 'gif' || raw === 'gifs') return 'motion';
  if (raw === 'figure' || raw === 'figures') return 'figure';
  if (raw === 'matchbox' || raw === 'the-matchbox' || raw === 'matchboxes') {
    return 'matchbox';
  }
  return 'all';
}

function parseViewFromUrl(
  pathname: string,
  search: string
): { view: AppView; tv: boolean } {
  const seg = getRouteSegment(pathname);
  if (seg === 'tv') return { view: 'stream', tv: true };
  if (seg === 'saved') return { view: 'saved', tv: false };
  // Gracefully support legacy ?view= / ?tab= links
  const params = new URLSearchParams(search);
  const rawTab = (params.get('tab') || '').trim().toLowerCase();
  const rawView = (params.get('view') || '').trim().toLowerCase();
  if (rawView === 'tv' || rawTab === 'tv') {
    return { view: 'stream', tv: true };
  }
  if (rawView === 'saved' || rawTab === 'saved') {
    return { view: 'saved', tv: false };
  }
  return { view: 'stream', tv: false };
}

function updateUrlParams(
  nextTab: MediaFilter,
  nextView: AppView,
  nextTv: boolean,
  mode: 'push' | 'replace' = 'push'
) {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    const base = getAppBasePath();
    let routeSeg = '';
    if (nextTv) routeSeg = 'tv';
    else if (nextView === 'saved') routeSeg = 'saved';
    else routeSeg = TAB_TO_SEGMENT[nextTab];

    const nextPath = routeSeg ? `${base}/${routeSeg}` : base ? `${base}/` : '/';
    url.searchParams.delete('tab');
    url.searchParams.delete('view');

    const nextHref = `${nextPath}${url.search}${url.hash}`;
    const currentHref = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (nextHref === currentHref) return;

    if (mode === 'push') {
      window.history.pushState(null, '', nextHref);
    } else {
      window.history.replaceState(null, '', nextHref);
    }
  } catch {
    // Ignore history errors in restricted frames
  }
}

function deduplicatePlates(list: ArchiveItem[]): ArchiveItem[] {
  const seenIds = new Set<string>();
  const seenUrls = new Set<string>();
  const seenTitles = new Set<string>();
  const result: ArchiveItem[] = [];

  for (const item of list) {
    if (!item?.id || seenIds.has(item.id)) continue;
    if (!item.proceduralPreset && !item.imageUrl?.trim()) continue;
    if (isDisallowedSourcePlate(item)) continue;
    if (!item.proceduralPreset && isIrritatingOrSpamAsset(item)) continue;
    const urlKey = canonicalMediaKey(item.imageUrl);
    const titleKey = normalizedTitleKey(item.title);
    if (urlKey && seenUrls.has(urlKey)) continue;
    if (titleKey && seenTitles.has(titleKey)) continue;

    seenIds.add(item.id);
    if (urlKey) seenUrls.add(urlKey);
    if (titleKey) seenTitles.add(titleKey);
    result.push(item);
  }
  return result;
}

type ThemePreference = 'system' | 'light' | 'dark';

function getSystemDarkPreference(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export default function App() {
  const [items, setItems] = useState<ArchiveItem[]>(() =>
    SEED_ARCHIVE_ITEMS.filter((it) => !isMatchboxPlate(it))
  );
  const [matchboxItems, setMatchboxItems] = useState<ArchiveItem[]>([]);
  const [isInitialHydrating, setIsInitialHydrating] = useState(true);

  const [themePreference, setThemePreference] = useState<ThemePreference>(() => {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved === 'dark' || saved === 'light') return saved;
    } catch {
      // Ignore storage errors
    }
    return 'system';
  });

  const [systemDark, setSystemDark] = useState<boolean>(getSystemDarkPreference);

  const isDark =
    themePreference === 'system' ? systemDark : themePreference === 'dark';

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [firestoreError, setFirestoreError] = useState<Error | null>(null);
  const [streamRevision, setStreamRevision] = useState(0);
  const [copiedSavedUrls, setCopiedSavedUrls] = useState(false);

  const [activeView, setActiveView] = useState<AppView>(() =>
    typeof window !== 'undefined'
      ? parseViewFromUrl(window.location.pathname, window.location.search).view
      : 'stream'
  );
  const [mediaFilter, setMediaFilter] = useState<MediaFilter>(() =>
    typeof window !== 'undefined'
      ? parseMediaFilterFromUrl(window.location.pathname, window.location.search)
      : 'all'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isTvOpen, setIsTvOpen] = useState(() =>
    typeof window !== 'undefined'
      ? parseViewFromUrl(window.location.pathname, window.location.search).tv
      : false
  );
  const [isScribbleOpen, setIsScribbleOpen] = useState(false);
  const [showBottomScribble, setShowBottomScribble] = useState(false);
  const [isSyncingArchive, setIsSyncingArchive] = useState(false);
  const manualRefreshRef = useRef<(() => Promise<void>) | null>(null);
  const streamLoadedRef = useRef(false);
  const streamPlateIdsRef = useRef<Set<string>>(new Set());
  const streamPlateKeysRef = useRef<Set<string>>(new Set());
  const syncedToStreamRef = useRef<Set<string>>(new Set());

  // Keep bottom scribble studio hidden until the user deep-scrolls to the bottom of the page
  useEffect(() => {
    const checkDeepBottom = () => {
      const doc = document.documentElement;
      const scrollTop = window.scrollY || doc.scrollTop || 0;
      const viewportH = window.innerHeight || 0;
      const scrollH = doc.scrollHeight || 0;
      const distanceFromBottom = scrollH - (scrollTop + viewportH);
      const isDeepScrolled = scrollTop > 320 && distanceFromBottom <= 160;
      const scrolledBackUp = scrollTop < 120;

      setShowBottomScribble((prev) => {
        if (scrolledBackUp) return false;
        if (isDeepScrolled) return true;
        return prev;
      });
    };

    checkDeepBottom();
    window.addEventListener('scroll', checkDeepBottom, { passive: true });
    window.addEventListener('resize', checkDeepBottom, { passive: true });
    return () => {
      window.removeEventListener('scroll', checkDeepBottom);
      window.removeEventListener('resize', checkDeepBottom);
    };
  }, []);

  if (firestoreError) {
    throw firestoreError;
  }

  // Follow OS theme changes dynamically when set to system default
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      if (themePreference === 'system') {
        localStorage.removeItem(THEME_KEY);
      } else {
        localStorage.setItem(THEME_KEY, themePreference);
      }
    } catch {
      // Ignore storage errors
    }
  }, [isDark, themePreference]);

  // Listen to Firebase Auth state — Saved is strictly for signed-in users
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setActiveView('stream');
        if (typeof window !== 'undefined') {
          const parsed = parseViewFromUrl(
            window.location.pathname,
            window.location.search
          );
          if (parsed.view === 'saved') {
            updateUrlParams(
              parseMediaFilterFromUrl(
                window.location.pathname,
                window.location.search
              ),
              'stream',
              parsed.tv,
              'replace'
            );
          }
        }
        setItems((prev) =>
          prev.map((it) => (it.saved ? { ...it, saved: false } : it))
        );
        setMatchboxItems((prev) =>
          prev.map((it) => (it.saved ? { ...it, saved: false } : it))
        );
      }
    });
    return () => unsub();
  }, []);

  // Keep tabs/views synced with browser Back/Forward navigation and normalize legacy query params
  useEffect(() => {
    const normalizeLegacyParams = () => {
      const params = new URLSearchParams(window.location.search);
      if (params.has('tab') || params.has('view')) {
        const nextFilter = parseMediaFilterFromUrl(
          window.location.pathname,
          window.location.search
        );
        const { view, tv } = parseViewFromUrl(
          window.location.pathname,
          window.location.search
        );
        updateUrlParams(
          nextFilter,
          view === 'saved' && !auth.currentUser ? 'stream' : view,
          tv,
          'replace'
        );
      }
    };
    normalizeLegacyParams();

    const handlePopState = () => {
      const nextFilter = parseMediaFilterFromUrl(
        window.location.pathname,
        window.location.search
      );
      const { view, tv } = parseViewFromUrl(
        window.location.pathname,
        window.location.search
      );
      setMediaFilter(nextFilter);
      setIsTvOpen(tv);
      setActiveView(view === 'saved' && !auth.currentUser ? 'stream' : view);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Subscribe to the shared, persistent URL-pointer catalog in Firestore (/streamPlates)
  useEffect(() => {
    const unsub = subscribeStreamPlates(
      (cloudStreamPlates) => {
        const cleanPlates = cloudStreamPlates.filter((sp) => {
          if (isMatchboxPlate(sp)) {
            return false;
          }
          if (isDisallowedSourcePlate(sp) || isIrritatingOrSpamAsset(sp)) {
            if (isStreamAdminUser(auth.currentUser)) {
              void deleteStreamPlateFromFirestore(sp.id).catch(() => {});
            }
            return false;
          }
          return true;
        });
        streamPlateIdsRef.current = new Set(cleanPlates.map((sp) => sp.id));
        streamPlateKeysRef.current = new Set(
          cleanPlates.map((sp) => canonicalMediaKey(sp.imageUrl)).filter(Boolean)
        );
        streamLoadedRef.current = true;
        setStreamRevision((r) => r + 1);

        if (cleanPlates.length === 0) return;

        setItems((prev) => {
          const savedIds = new Set(prev.filter((it) => it.saved).map((it) => it.id));
          const savedKeys = new Set(
            prev
              .filter((it) => it.saved)
              .map((it) => canonicalMediaKey(it.imageUrl))
              .filter(Boolean)
          );
          const hydrated = cleanPlates.map((sp) => ({
            ...sp,
            saved: savedIds.has(sp.id) || savedKeys.has(canonicalMediaKey(sp.imageUrl)),
          }));
          return deduplicatePlates([...hydrated, ...prev]);
        });
      },
      (err) => {
        setFirestoreError(err);
      }
    );
    return () => unsub();
  }, []);

  // Subscribe to signed-in user's Firestore Saved vault
  useEffect(() => {
    if (!authReady || !user) return;
    const unsub = subscribeUserPlates(
      user.uid,
      (cloudPlates) => {
        if (cloudPlates.length === 0) return;
        const cleanSaved = cloudPlates.filter((cp) => {
          if (isDisallowedSourcePlate(cp)) {
            void deletePlateFromFirestore(user.uid, cp.id).catch(() => {});
            return false;
          }
          return true;
        });
        if (cleanSaved.length === 0) return;
        const savedStream = cleanSaved.filter((cp) => !isMatchboxPlate(cp));
        const savedMatchboxes = cleanSaved.filter((cp) => isMatchboxPlate(cp));

        if (savedStream.length > 0) {
          setItems((prev) => {
            const map = new Map<string, ArchiveItem>();
            for (const it of prev) map.set(it.id, it);
            for (const cp of savedStream) map.set(cp.id, cp);
            return deduplicatePlates(Array.from(map.values()));
          });
        }
        if (savedMatchboxes.length > 0) {
          setMatchboxItems((prev) => {
            const map = new Map<string, ArchiveItem>();
            for (const it of prev) map.set(it.id, it);
            for (const cp of savedMatchboxes) map.set(cp.id, cp);
            return deduplicatePlates(Array.from(map.values()));
          });
        }
      },
      (err) => {
        setFirestoreError(err);
      }
    );
    return () => unsub();
  }, [authReady, user]);

  // Hydrate curated archive from GitHub Gist (single source of truth) with rate-limit-free CDN & repo fallback
  useEffect(() => {
    let cancelled = false;
    let lastFetchAt = 0;
    let apiRateLimitedUntil = 0;

    const extractGistId = (rawValue?: string): string => {
      const trimmed = String(rawValue || '').trim();
      if (!trimmed) return '';
      if (/^[a-f0-9]{16,}$/i.test(trimmed)) return trimmed;
      const cleaned = trimmed.replace(/[?#].*$/, '').replace(/\/+$/, '');
      const parts = cleaned.split('/').filter(Boolean);
      const last = parts[parts.length - 1] || '';
      return /^[a-f0-9]{16,}$/i.test(last) ? last : '';
    };

    const rawEnvGist = import.meta.env.VITE_GIST_ID as string | undefined;
    const rawEnvGistFile = import.meta.env.VITE_GIST_FILENAME as string | undefined;
    const rawEnvMatchboxFile = import.meta.env.VITE_MATCHBOX_FILENAME as string | undefined;
    const gistId = extractGistId(rawEnvGist || gistConfig.gistId);
    const gistFilename = (rawEnvGistFile || gistConfig.filename || 'curated-archive.json').trim();
    const matchboxFilename = (
      rawEnvMatchboxFile ||
      (typeof gistConfig.matchboxFilename === 'string' && gistConfig.matchboxFilename) ||
      'matchbox-archive.json'
    ).trim();

    const envRepo = import.meta.env.VITE_GITHUB_REPO as string | undefined;
    const envRef = (import.meta.env.VITE_GITHUB_REF as string | undefined) || 'main';

    let repoSlug = envRepo && envRepo.includes('/') ? envRepo : '';
    if (
      !repoSlug &&
      typeof window !== 'undefined' &&
      window.location.hostname.endsWith('.github.io')
    ) {
      const owner = window.location.hostname.replace(/\.github\.io$/i, '');
      const repoSeg = window.location.pathname.split('/').filter(Boolean)[0];
      if (owner && repoSeg) {
        repoSlug = `${owner}/${repoSeg}`;
      }
    }

    const gistOwner =
      (typeof gistConfig.owner === 'string' && gistConfig.owner.trim()) ||
      (repoSlug ? repoSlug.split('/')[0] : '') ||
      'pappater';

    const applyRemoteItems = (remoteItems: ArchiveItem[]) => {
      const sanitized = remoteItems.filter(
        (r) =>
          !isMatchboxPlate(r) &&
          !isDisallowedSourcePlate(r) &&
          !isIrritatingOrSpamAsset(r)
      );
      if (sanitized.length === 0) return false;

      setItems((prev) => {
        const savedIds = new Set(prev.filter((it) => it.saved).map((it) => it.id));
        const savedKeys = new Set(
          prev
            .filter((it) => it.saved)
            .map((it) => canonicalMediaKey(it.imageUrl))
            .filter(Boolean)
        );
        const normalized = sanitized.map((r) => ({
          ...r,
          saved:
            savedIds.has(r.id) || savedKeys.has(canonicalMediaKey(r.imageUrl)),
        }));
        return deduplicatePlates([...normalized, ...prev]);
      });
      return true;
    };

    const applyRemoteMatchboxItems = (remoteItems: ArchiveItem[]) => {
      const sanitized = remoteItems.filter(
        (r) => !isDisallowedSourcePlate(r) && Boolean(r?.imageUrl?.trim())
      );
      if (sanitized.length === 0) return false;

      setMatchboxItems((prev) => {
        const savedIds = new Set(prev.filter((it) => it.saved).map((it) => it.id));
        const savedKeys = new Set(
          prev
            .filter((it) => it.saved)
            .map((it) => canonicalMediaKey(it.imageUrl))
            .filter(Boolean)
        );
        const normalized = sanitized.map((r) => ({
          ...r,
          saved:
            savedIds.has(r.id) || savedKeys.has(canonicalMediaKey(r.imageUrl)),
        }));
        return deduplicatePlates([...normalized, ...prev]);
      });
      return true;
    };

    const readGistFileJson = async (
      fileObj?: { filename?: string; content?: string; raw_url?: string; truncated?: boolean }
    ): Promise<ArchiveItem[] | null> => {
      if (!fileObj) return null;
      let rawText = fileObj.content || '';
      if (fileObj.truncated || !rawText) {
        if (!fileObj.raw_url) return null;
        const rawRes = await fetch(fileObj.raw_url, { cache: 'no-store' });
        if (!rawRes.ok) return null;
        rawText = await rawRes.text();
      }
      const parsed = JSON.parse(rawText) as ArchiveItem[] | null;
      return Array.isArray(parsed) ? parsed : null;
    };

    const fetchFromGist = async (
      forceApi = false
    ): Promise<{ mainLoaded: boolean; matchboxLoaded: boolean }> => {
      const outcome = { mainLoaded: false, matchboxLoaded: false };
      if (!gistId) return outcome;
      const now = Date.now();

      // 1. Try uncached GitHub Gist API first (unless recently rate-limited)
      if (forceApi || now >= apiRateLimitedUntil) {
        try {
          const res = await fetch(
            `https://api.github.com/gists/${encodeURIComponent(gistId)}?t=${now}`,
            {
              cache: 'no-store',
              headers: { Accept: 'application/vnd.github+json' },
            }
          );
          if (res.status === 403 || res.status === 429) {
            apiRateLimitedUntil = now + 600000;
          } else if (res.ok) {
            const gist = (await res.json()) as {
              files?: Record<
                string,
                { filename?: string; content?: string; raw_url?: string; truncated?: boolean }
              >;
            };
            const files = gist?.files || {};
            const mainFileObj =
              files[gistFilename] ||
              Object.values(files).find(
                (f) => f?.filename?.endsWith('.json') && f.filename !== matchboxFilename
              );
            const matchboxFileObj = files[matchboxFilename];

            if (mainFileObj) {
              const parsed = await readGistFileJson(mainFileObj);
              if (cancelled) return outcome;
              if (parsed && parsed.length > 0) applyRemoteItems(parsed);
              outcome.mainLoaded = true;
            }
            if (matchboxFileObj) {
              const parsedMb = await readGistFileJson(matchboxFileObj);
              if (cancelled) return outcome;
              if (parsedMb && parsedMb.length > 0) {
                outcome.matchboxLoaded = applyRemoteMatchboxItems(parsedMb);
              }
            }
            return outcome;
          }
        } catch {
          // Fall through to rate-limit-free gist.githubusercontent.com CDN
        }
      }

      // 2. Fallback to gist.githubusercontent.com (no 60 req/hr API rate limit)
      if (gistOwner) {
        await Promise.all([
          (async () => {
            try {
              const cdnRes = await fetch(
                `https://gist.githubusercontent.com/${encodeURIComponent(gistOwner)}/${encodeURIComponent(
                  gistId
                )}/raw/${encodeURIComponent(gistFilename)}?t=${now}`,
                { cache: 'no-store' }
              );
              if (cdnRes.ok) {
                const parsed = (await cdnRes.json()) as ArchiveItem[] | null;
                if (!cancelled && Array.isArray(parsed)) {
                  if (parsed.length > 0) applyRemoteItems(parsed);
                  outcome.mainLoaded = true;
                }
              }
            } catch {
              // Fall through to repo/local archive
            }
          })(),
          (async () => {
            try {
              const mbRes = await fetch(
                `https://gist.githubusercontent.com/${encodeURIComponent(gistOwner)}/${encodeURIComponent(
                  gistId
                )}/raw/${encodeURIComponent(matchboxFilename)}?t=${now}`,
                { cache: 'no-store' }
              );
              if (mbRes.ok) {
                const parsed = (await mbRes.json()) as ArchiveItem[] | null;
                if (!cancelled && Array.isArray(parsed) && parsed.length > 0) {
                  outcome.matchboxLoaded = applyRemoteMatchboxItems(parsed);
                }
              }
            } catch {
              // Fall through to repo/local matchbox archive
            }
          })(),
        ]);
      }

      return outcome;
    };

    const fetchFromFallbacks = async (
      repoRelativePath: string,
      localRelativePath: string,
      cacheBucket: number,
      applyFn: (data: ArchiveItem[]) => boolean
    ) => {
      const candidates: Array<{ url: string; headers?: Record<string, string> }> = [];
      if (repoSlug) {
        candidates.push({
          url: `https://api.github.com/repos/${repoSlug}/contents/${repoRelativePath}?ref=${encodeURIComponent(
            envRef
          )}`,
          headers: { Accept: 'application/vnd.github.raw+json' },
        });
        candidates.push({
          url: `https://raw.githubusercontent.com/${repoSlug}/${encodeURIComponent(
            envRef
          )}/${repoRelativePath}?t=${cacheBucket}`,
        });
      }
      candidates.push({ url: `${localRelativePath}?t=${cacheBucket}` });

      for (const candidate of candidates) {
        if (cancelled) return;
        try {
          const res = await fetch(candidate.url, {
            cache: 'no-store',
            headers: candidate.headers,
          });
          if (!res.ok) continue;
          const remoteItems = (await res.json()) as ArchiveItem[] | null;
          if (cancelled || !Array.isArray(remoteItems) || remoteItems.length === 0) {
            continue;
          }
          if (applyFn(remoteItems)) return;
        } catch {
          // Try next fallback URL
        }
      }
    };

    const fetchLatestArchive = async (force = false) => {
      if (cancelled) return;
      const now = Date.now();
      if (!force && now - lastFetchAt < 5000) return;
      lastFetchAt = now;
      if (force) setIsSyncingArchive(true);

      try {
        let mainLoaded = false;
        let matchboxLoaded = false;

        if (gistId) {
          const res = await fetchFromGist(force);
          mainLoaded = res.mainLoaded;
          matchboxLoaded = res.matchboxLoaded;
          if (cancelled) return;
        }

        const cacheBucket = force ? now : Math.floor(now / 60000);
        const fallbackTasks: Array<Promise<void>> = [];

        if (!mainLoaded) {
          fallbackTasks.push(
            fetchFromFallbacks(
              'public/curated-archive.json',
              `${getAppBasePath()}/curated-archive.json`,
              cacheBucket,
              applyRemoteItems
            )
          );
        }

        if (!matchboxLoaded) {
          fallbackTasks.push(
            fetchFromFallbacks(
              'public/matchbox-archive.json',
              `${getAppBasePath()}/matchbox-archive.json`,
              cacheBucket,
              applyRemoteMatchboxItems
            )
          );
        }

        if (fallbackTasks.length > 0) {
          await Promise.all(fallbackTasks);
        }
      } finally {
        if (force && !cancelled) setIsSyncingArchive(false);
      }
    };

    manualRefreshRef.current = () => fetchLatestArchive(true);

    const safetyTimer = window.setTimeout(() => {
      if (!cancelled) setIsInitialHydrating(false);
    }, 850);

    void fetchLatestArchive().finally(() => {
      window.clearTimeout(safetyTimer);
      if (!cancelled) setIsInitialHydrating(false);
    });

    const intervalId = window.setInterval(() => {
      void fetchLatestArchive();
    }, 60000);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        void fetchLatestArchive();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);

    return () => {
      cancelled = true;
      manualRefreshRef.current = null;
      window.clearTimeout(safetyTimer);
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
    };
  }, []);

  // Grow the persistent Firestore URL-pointer catalog over time when a curator is signed in
  useEffect(() => {
    if (!authReady || !user?.emailVerified || !streamLoadedRef.current) return;

    const unsynced = items
      .filter((plate) => {
        if (
          isMatchboxPlate(plate) ||
          isDisallowedSourcePlate(plate) ||
          isIrritatingOrSpamAsset(plate) ||
          !canStoreUrlInStreamCatalog(plate)
        ) {
          return false;
        }
        if (syncedToStreamRef.current.has(plate.id)) return false;
        if (streamPlateIdsRef.current.has(plate.id)) return false;
        const urlKey = canonicalMediaKey(plate.imageUrl);
        if (urlKey && streamPlateKeysRef.current.has(urlKey)) return false;
        return true;
      })
      .slice(0, 25);

    if (unsynced.length === 0) return;

    for (const plate of unsynced) {
      syncedToStreamRef.current.add(plate.id);
      void createStreamPlateInFirestore(user.uid, plate);
    }
  }, [authReady, user, items, streamRevision]);

  const activePool = useMemo(
    () => (mediaFilter === 'matchbox' ? matchboxItems : items),
    [mediaFilter, matchboxItems, items]
  );

  const visibleItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const base = activePool.filter((item) => {
      if (activeView === 'saved') {
        if (!user || !item.saved) return false;
      }
      if (
        mediaFilter !== 'all' &&
        mediaFilter !== 'matchbox' &&
        item.kind !== mediaFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.creator.toLowerCase().includes(q) ||
        item.sourceLabel.toLowerCase().includes(q) ||
        item.tags.some((t) => t.toLowerCase().includes(q))
      );
    });

    return [...base].sort((a, b) => {
      const timeA = Date.parse(a.curatedAt || '') || 0;
      const timeB = Date.parse(b.curatedAt || '') || 0;
      if (timeB !== timeA) return timeB - timeA;
      if (b.indexNumber !== a.indexNumber) return b.indexNumber - a.indexNumber;
      return a.id.localeCompare(b.id);
    });
  }, [activePool, activeView, user, mediaFilter, searchQuery]);

  const selectedItem = useMemo(
    () =>
      items.find((i) => i.id === selectedId) ??
      matchboxItems.find((i) => i.id === selectedId) ??
      null,
    [items, matchboxItems, selectedId]
  );

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Unable to complete Google sign-in.'
      );
    }
  };

  const handleSignOut = async () => {
    setAuthError(null);
    try {
      await signOutUser();
    } catch {
      // Ignore sign-out errors
    }
  };

  const handleToggleSave = (id: string) => {
    if (!user) {
      void handleSignIn();
      return;
    }

    const isMb = matchboxItems.some((i) => i.id === id);
    const target = isMb
      ? matchboxItems.find((i) => i.id === id)
      : items.find((i) => i.id === id);
    if (!target) return;
    const nextSaved = !target.saved;

    if (isMb) {
      setMatchboxItems((prev) =>
        prev.map((item) =>
          item.id === id ? { ...item, saved: nextSaved } : item
        )
      );
    } else {
      setItems((prev) =>
        prev.map((item) =>
          item.id === id ? { ...item, saved: nextSaved } : item
        )
      );
    }

    void updatePlateSavedInFirestore(user.uid, id, nextSaved).catch(() => {
      void createPlateInFirestore(user.uid, { ...target, saved: nextSaved });
    });
  };

  const isAdmin = isStreamAdminUser(user);

  const handleRemoveItem = (id: string) => {
    if (!isAdmin || !user) return;
    const isMb = matchboxItems.some((i) => i.id === id);
    if (isMb) {
      setMatchboxItems((prev) => prev.filter((item) => item.id !== id));
    } else {
      setItems((prev) => prev.filter((item) => item.id !== id));
      void deleteStreamPlateFromFirestore(id).catch((err) => {
        setFirestoreError(err instanceof Error ? err : new Error(String(err)));
      });
    }
    void deletePlateFromFirestore(user.uid, id).catch(() => {
      // Ignore if not in admin's personal Saved vault
    });
  };

  const handleDeadMediaDetected = (id: string) => {
    if (isAdmin && user) {
      void deleteStreamPlateFromFirestore(id).catch(() => {
        // Ignore if plate came only from static JSON
      });
      void deletePlateFromFirestore(user.uid, id).catch(() => {
        // Ignore if not in admin's personal Saved vault
      });
    }
  };

  const handleExportSavedJson = () => {
    if (!user) return;
    const savedList = visibleItems.map((item) => ({
      id: item.id,
      indexNumber: item.indexNumber,
      title: item.title,
      creator: item.creator,
      kind: item.kind,
      source: item.source,
      sourceLabel: item.sourceLabel,
      imageUrl: item.imageUrl ?? null,
      sourceUrl: item.sourceUrl ?? null,
      creditUrl: item.creditUrl ?? null,
      aspectRatio: item.aspectRatio,
      palette: item.palette,
      tags: item.tags,
      metrics: item.metrics,
      curatedAt: item.curatedAt,
    }));
    const blob = new Blob([`${JSON.stringify(savedList, null, 2)}\n`], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ottraikal-saved-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleCopySavedUrls = async () => {
    const lines = visibleItems
      .filter((item) => Boolean(item.imageUrl))
      .map(
        (item) =>
          `${item.imageUrl}  # ${item.title} (${item.creator})`
      )
      .join('\n');
    if (!lines) return;
    try {
      await navigator.clipboard.writeText(lines);
      setCopiedSavedUrls(true);
      window.setTimeout(() => setCopiedSavedUrls(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleCycleLightbox = (direction: -1 | 1) => {
    if (!selectedItem || visibleItems.length === 0) return;
    const idx = visibleItems.findIndex((i) => i.id === selectedItem.id);
    if (idx === -1) return;
    const nextIdx =
      (idx + direction + visibleItems.length) % visibleItems.length;
    setSelectedId(visibleItems[nextIdx].id);
  };

  return (
    <div className="min-h-screen flex flex-col bg-neutral-50 text-neutral-950 dark:bg-[#08080A] dark:text-neutral-100">
      <Header
        user={user}
        authReady={authReady}
        onOpenScribble={() => setIsScribbleOpen(true)}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
      />

      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-8 pt-20 pb-16">
        {authError && (
          <div className="mb-4 px-4 py-2.5 text-xs border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 flex items-center justify-between gap-4">
            <span>{authError}</span>
            <button
              type="button"
              onClick={() => setAuthError(null)}
              className="underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Whisper-quiet minimalist toolbar */}
        <div className="pb-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-5 text-xs font-medium overflow-x-auto">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'still', label: 'Stills' },
                { id: 'motion', label: 'Motion' },
                { id: 'figure', label: 'Figures' },
                { id: 'matchbox', label: 'The Matchbox' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setMediaFilter(tab.id);
                  setActiveView('stream');
                  setIsTvOpen(false);
                  updateUrlParams(tab.id, 'stream', false, 'push');
                }}
                className={`py-1 border-b transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeView === 'stream' && mediaFilter === tab.id
                    ? 'text-neutral-950 dark:text-neutral-50 border-neutral-950 dark:border-neutral-50'
                    : 'text-neutral-500 dark:text-neutral-400 border-transparent hover:text-neutral-950 dark:hover:text-neutral-100'
                }`}
              >
                {tab.label}
              </button>
            ))}

            <span className="h-3.5 w-px bg-neutral-300 dark:bg-neutral-800" />

            <button
              type="button"
              onClick={() => {
                setIsTvOpen(true);
                updateUrlParams(mediaFilter, activeView, true, 'push');
              }}
              className="py-1 border-b border-transparent whitespace-nowrap shrink-0 text-neutral-500 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-neutral-100 transition-colors cursor-pointer"
            >
              TV
            </button>

            {user && (
              <button
                type="button"
                onClick={() => {
                  const nextView: AppView = activeView === 'saved' ? 'stream' : 'saved';
                  setActiveView(nextView);
                  updateUrlParams(mediaFilter, nextView, isTvOpen, 'push');
                }}
                className={`py-1 border-b whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  activeView === 'saved'
                    ? 'text-rose-600 border-rose-600 font-semibold'
                    : 'text-neutral-500 dark:text-neutral-400 border-transparent hover:text-neutral-950 dark:hover:text-neutral-100'
                }`}
              >
                Saved
              </button>
            )}
          </div>

          <div className="flex items-center gap-3 ml-auto">
            <span className="text-xs font-mono text-neutral-500 dark:text-neutral-400 tabular-nums whitespace-nowrap">
              {visibleItems.length !== activePool.length
                ? `${visibleItems.length} / ${activePool.length}`
                : activePool.length}{' '}
              {activePool.length === 1 ? 'plate' : 'plates'}
            </span>

            <span className="h-3.5 w-px bg-neutral-300 dark:bg-neutral-800 hidden sm:inline-block" />

            <div className="relative w-36 sm:w-48">
              <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter..."
                aria-label="Filter stream"
                className="w-full pl-8 pr-2.5 py-1 text-xs bg-transparent border-b border-neutral-200 dark:border-neutral-800 text-neutral-950 dark:text-neutral-100 focus:outline-none focus:border-neutral-900 dark:focus:border-neutral-300"
              />
            </div>

            <button
              type="button"
              onClick={() => void manualRefreshRef.current?.()}
              disabled={isSyncingArchive}
              aria-label="Sync latest curated plates"
              title="Sync latest curated plates"
              className="p-1.5 text-neutral-500 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw
                className={`w-4 h-4 ${isSyncingArchive ? 'animate-spin' : ''}`}
              />
            </button>

            <button
              type="button"
              onClick={() =>
                setThemePreference(isDark ? 'light' : 'dark')
              }
              aria-label={isDark ? 'Switch to Light gallery' : 'Switch to Darkroom'}
              title={isDark ? 'Light gallery' : 'Darkroom'}
              className="p-1.5 text-neutral-500 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white transition-colors cursor-pointer"
            >
              {isDark ? (
                <Sun className="w-4 h-4" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>

        {/* Saved Export & Reuse Bar (signed-in users) */}
        {activeView === 'saved' && user && visibleItems.length > 0 && (
          <div className="pb-5 flex flex-wrap items-center justify-between gap-3 text-xs text-neutral-500 dark:text-neutral-400">
            <span className="font-mono">
              {visibleItems.length} saved {visibleItems.length === 1 ? 'plate' : 'plates'}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopySavedUrls}
                className="px-3 py-1.5 border border-neutral-300 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 hover:border-neutral-950 dark:hover:border-neutral-200 transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                {copiedSavedUrls ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" /> Copied URLs
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" /> Copy URLs
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleExportSavedJson}
                className="px-3 py-1.5 border border-neutral-300 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 hover:border-neutral-950 dark:hover:border-neutral-200 transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Export JSON
              </button>
            </div>
          </div>
        )}

        {/* Pure Visual Masonry Stream */}
        <MasonryStream
          items={visibleItems}
          resetKey={`${activeView}:${mediaFilter}:${searchQuery.trim().toLowerCase()}`}
          isLoading={isInitialHydrating}
          isSignedIn={Boolean(user)}
          onSelect={(item) => setSelectedId(item.id)}
          onToggleSave={handleToggleSave}
          onRequireSignIn={handleSignIn}
          onDeadMediaDetected={handleDeadMediaDetected}
          emptyMessage={
            activeView === 'saved'
              ? 'Bookmark any plate from the stream to save it to your account.'
              : 'No plates match this filter.'
          }
        />
      </main>

      {/* Bottom WebGL Artistic Pen-Scribble Graphic — revealed only after deep scroll to bottom */}
      {showBottomScribble && (
        <footer className="mt-12">
          <button
            type="button"
            onClick={() => setIsScribbleOpen(true)}
            aria-label="Open Scribble Studio"
            title="Click to open Scribble Studio"
            className="block w-full text-left cursor-pointer group focus-visible:outline-2 focus-visible:outline-rose-600"
          >
            <PenScribbleWebGL isDark={isDark} />
          </button>
          <div className="max-w-[1440px] mx-auto px-4 sm:px-8 py-4 flex flex-wrap items-center justify-between gap-3 text-[11px] font-mono text-neutral-500 dark:text-neutral-500">
            <button
              type="button"
              onClick={() => setIsScribbleOpen(true)}
              className="hover:text-neutral-950 dark:hover:text-neutral-200 transition-colors cursor-pointer"
            >
              ஒற்றைக்கல் · Ottraikal — Open Scribble Studio
            </button>
            <span>{items.length} curated plates</span>
          </div>
        </footer>
      )}

      <ScribbleStudio
        isOpen={isScribbleOpen}
        isDark={isDark}
        onClose={() => setIsScribbleOpen(false)}
      />

      <LightboxModal
        item={selectedItem}
        isSignedIn={Boolean(user)}
        canDelete={isAdmin}
        onClose={() => setSelectedId(null)}
        onPrev={() => handleCycleLightbox(-1)}
        onNext={() => handleCycleLightbox(1)}
        onToggleSave={handleToggleSave}
        onRequireSignIn={handleSignIn}
        onRemove={handleRemoveItem}
      />

      {isTvOpen && (
        <TvMode
          items={items}
          isSignedIn={Boolean(user)}
          onRequireSignIn={handleSignIn}
          onExit={() => {
            setIsTvOpen(false);
            updateUrlParams(mediaFilter, activeView, false, 'push');
          }}
          onToggleSave={handleToggleSave}
          onDeadMediaDetected={handleDeadMediaDetected}
        />
      )}
    </div>
  );
}
