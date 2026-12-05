import { useEffect, useMemo, useRef, useState } from 'react';
import { Bookmark, Maximize2 } from 'lucide-react';
import { verifyUrlIsNotTakedown } from '../services/scraper';
import type { ArchiveItem } from '../types/archive';
import { CinemaFilterOverlay } from './CinemaFilterOverlay';
import { ProceduralVisual } from './ProceduralVisual';

interface MasonryStreamProps {
  items: ArchiveItem[];
  resetKey?: string;
  isLoading?: boolean;
  isSignedIn: boolean;
  onSelect: (item: ArchiveItem) => void;
  onToggleSave: (id: string) => void;
  onRequireSignIn: () => void;
  onDeadMediaDetected?: (id: string) => void;
  emptyMessage: string;
}

const KIND_LABELS: Record<ArchiveItem['kind'], string> = {
  still: 'Still',
  motion: 'Motion',
  figure: 'Figure',
};

const INITIAL_BATCH = 24;
const BATCH_STEP = 16;

const SKELETON_ASPECTS = [
  '4 / 5',
  '1 / 1',
  '16 / 10',
  '3 / 4',
  '5 / 4',
  '2 / 3',
  '4 / 3',
  '4 / 5',
  '1 / 1',
  '3 / 4',
  '16 / 11',
  '4 / 5',
];

function getResponsiveColumnCount(): number {
  if (typeof window === 'undefined') return 4;
  const w = window.innerWidth;
  if (w >= 1280) return 4;
  if (w >= 1024) return 3;
  if (w >= 640) return 2;
  return 1;
}

function ArchiveCard({
  item,
  isSignedIn,
  onSelect,
  onToggleSave,
  onRequireSignIn,
  onDeadMediaDetected,
}: {
  item: ArchiveItem;
  isSignedIn: boolean;
  onSelect: (item: ArchiveItem) => void;
  onToggleSave: (id: string) => void;
  onRequireSignIn: () => void;
  onDeadMediaDetected?: (id: string) => void;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const [mediaLoaded, setMediaLoaded] = useState(Boolean(item.proceduralPreset));
  const [isNearViewport, setIsNearViewport] = useState(false);
  const cardRef = useRef<HTMLElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const formattedIndex = `#${String(item.indexNumber).padStart(4, '0')}`;
  const isSaved = isSignedIn && item.saved;
  const isVideo = Boolean(
    !item.proceduralPreset &&
      item.imageUrl &&
      /\.(mp4|webm|m4v)(\?|$)/i.test(item.imageUrl)
  );

  // Viewport-aware video play/pause without reordering or auto-paginating
  useEffect(() => {
    const el = cardRef.current;
    if (!el) return;

    const io = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        if (entry.isIntersecting) {
          setIsNearViewport(true);
          if (videoRef.current && videoRef.current.paused) {
            void videoRef.current.play().catch(() => {});
          }
        } else if (videoRef.current && !videoRef.current.paused) {
          videoRef.current.pause();
        }
      },
      { rootMargin: '260px 0px' }
    );

    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (
      !isNearViewport ||
      item.proceduralPreset ||
      !item.imageUrl ||
      !/media\.tumblr\.com/i.test(item.imageUrl)
    ) {
      return;
    }
    let cancelled = false;
    void verifyUrlIsNotTakedown(item.imageUrl, item.kind).then((ok) => {
      if (!cancelled && !ok) {
        setImgFailed(true);
        onDeadMediaDetected?.(item.id);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [
    isNearViewport,
    item.id,
    item.imageUrl,
    item.kind,
    item.proceduralPreset,
    onDeadMediaDetected,
  ]);

  if (!item.proceduralPreset && (!item.imageUrl || imgFailed)) {
    return null;
  }

  return (
    <article ref={cardRef} className="mb-7 group">
      <div className="relative overflow-hidden bg-neutral-200/60 dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800/80">
        <button
          type="button"
          onClick={() => onSelect(item)}
          className="block w-full text-left cursor-zoom-in focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600"
          aria-label={`Inspect ${item.title}`}
        >
          <div
            className="relative w-full overflow-hidden"
            style={{ aspectRatio: item.aspectRatio }}
          >
            {item.proceduralPreset ? (
              <ProceduralVisual
                preset={item.proceduralPreset}
                className={`grayscale contrast-[1.08] group-hover:grayscale-0 group-hover:contrast-100 transition-[filter,transform] duration-300 ease-out group-hover:scale-[1.02] ${
                  item.kind === 'motion' ? 'cinema-gate-drift' : ''
                }`}
              />
            ) : isVideo ? (
              isNearViewport ? (
                <video
                  ref={videoRef}
                  src={item.imageUrl}
                  autoPlay
                  loop
                  muted
                  playsInline
                  preload="metadata"
                  onLoadedData={() => setMediaLoaded(true)}
                  onError={() => setImgFailed(true)}
                  className={`w-full h-full object-cover grayscale contrast-[1.12] group-hover:grayscale-0 group-hover:contrast-100 transition-[filter,transform,opacity] duration-300 ease-out group-hover:scale-[1.03] ${
                    item.kind === 'motion' ? 'cinema-gate-drift' : ''
                  } ${mediaLoaded ? 'opacity-100' : 'opacity-0'}`}
                />
              ) : (
                <div className="w-full h-full bg-neutral-200/40 dark:bg-neutral-900" />
              )
            ) : (
              <img
                src={item.imageUrl}
                alt={item.title}
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                onLoad={(e) => {
                  if (
                    e.currentTarget.naturalWidth < 10 ||
                    e.currentTarget.naturalHeight < 10
                  ) {
                    setImgFailed(true);
                    return;
                  }
                  setMediaLoaded(true);
                }}
                className={`w-full h-full object-cover grayscale contrast-[1.08] group-hover:grayscale-0 group-hover:contrast-100 transition-[filter,transform,opacity] duration-300 ease-out group-hover:scale-[1.02] ${
                  item.kind === 'motion' ? 'cinema-gate-drift' : ''
                } ${mediaLoaded ? 'opacity-100' : 'opacity-0'}`}
              />
            )}

            {item.kind === 'motion' && <CinemaFilterOverlay variant="card" />}
          </div>

          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex items-end justify-between p-4">
            <div className="pr-10">
              <p className="text-sm font-medium text-white line-clamp-1">
                {item.title}
              </p>
              <p className="text-xs text-neutral-300 mt-0.5 line-clamp-1">
                Credit: {item.creator}
              </p>
            </div>
            <Maximize2 className="w-4 h-4 text-white/90 shrink-0" aria-hidden="true" />
          </div>
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            if (!isSignedIn) {
              onRequireSignIn();
              return;
            }
            onToggleSave(item.id);
          }}
          aria-label={
            !isSignedIn
              ? `Sign in to save ${item.title}`
              : isSaved
              ? `Remove ${item.title} from saved`
              : `Save ${item.title}`
          }
          title={
            !isSignedIn
              ? 'Sign in with Google to save'
              : isSaved
              ? 'Saved in vault'
              : 'Save to vault'
          }
          className={`absolute top-3 right-3 w-9 h-9 flex items-center justify-center transition-opacity duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-rose-600 ${
            isSaved
              ? 'opacity-100 bg-neutral-950/85 text-rose-500'
              : 'opacity-0 group-hover:opacity-100 focus:opacity-100 bg-neutral-950/75 text-white hover:text-rose-400'
          }`}
        >
          <Bookmark
            className="w-4 h-4"
            fill={isSaved ? 'currentColor' : 'none'}
            aria-hidden="true"
          />
        </button>
      </div>

      <div className="mt-2 flex items-center justify-between gap-3 text-[11px] text-neutral-500 dark:text-neutral-500">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-mono text-neutral-800 dark:text-neutral-300 shrink-0">
            {formattedIndex}
          </span>
          <span aria-hidden="true">·</span>
          {item.creditUrl || item.sourceUrl ? (
            <a
              href={item.creditUrl || item.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="truncate hover:text-neutral-950 dark:hover:text-neutral-200 transition-colors"
            >
              {item.creator}
            </a>
          ) : (
            <span className="truncate">{item.creator}</span>
          )}
        </div>
        <span className="shrink-0 text-neutral-400 dark:text-neutral-600">
          {KIND_LABELS[item.kind]}
        </span>
      </div>
    </article>
  );
}

export function MasonryStream({
  items,
  resetKey = '',
  isLoading = false,
  isSignedIn,
  onSelect,
  onToggleSave,
  onRequireSignIn,
  onDeadMediaDetected,
  emptyMessage,
}: MasonryStreamProps) {
  const [visibleLimit, setVisibleLimit] = useState(INITIAL_BATCH);
  const [columnCount, setColumnCount] = useState<number>(getResponsiveColumnCount);

  useEffect(() => {
    const onResize = () => setColumnCount(getResponsiveColumnCount());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Only reset visible count when user switches filter, tab, or search query
  useEffect(() => {
    setVisibleLimit(INITIAL_BATCH);
  }, [resetKey]);

  const displayedItems = useMemo(
    () => items.slice(0, visibleLimit),
    [items, visibleLimit]
  );

  // Distribute items strictly round-robin so appending more NEVER shuffles earlier columns
  const columnBuckets = useMemo(() => {
    const cols: ArchiveItem[][] = Array.from({ length: columnCount }, () => []);
    displayedItems.forEach((item, idx) => {
      cols[idx % columnCount].push(item);
    });
    return cols;
  }, [displayedItems, columnCount]);

  if (isLoading) {
    return (
      <div
        aria-busy="true"
        aria-label="Loading archival stream"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6 items-start"
      >
        {SKELETON_ASPECTS.slice(0, columnCount * 2).map((aspect, idx) => (
          <div key={idx} className="mb-7">
            <div
              className="w-full bg-neutral-200/70 dark:bg-neutral-900 border border-neutral-200/60 dark:border-neutral-800/60 animate-pulse"
              style={{ aspectRatio: aspect }}
            />
            <div className="mt-2 h-3 w-28 bg-neutral-200/60 dark:bg-neutral-900" />
          </div>
        ))}
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="py-24 text-center border border-dashed border-neutral-300 dark:border-neutral-800">
        <p className="font-display text-lg text-neutral-800 dark:text-neutral-200">
          No archival plates match this filter
        </p>
        <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1.5 max-w-md mx-auto">
          {emptyMessage}
        </p>
      </div>
    );
  }

  const hasMore = visibleLimit < items.length;
  const remainingCount = items.length - displayedItems.length;

  return (
    <>
      <div
        className="grid gap-6 items-start"
        style={{
          gridTemplateColumns: `repeat(${columnCount}, minmax(0, 1fr))`,
        }}
      >
        {columnBuckets.map((colItems, colIdx) => (
          <div key={colIdx} className="min-w-0">
            {colItems.map((item) => (
              <ArchiveCard
                key={item.id}
                item={item}
                isSignedIn={isSignedIn}
                onSelect={onSelect}
                onToggleSave={onToggleSave}
                onRequireSignIn={onRequireSignIn}
                onDeadMediaDetected={onDeadMediaDetected}
              />
            ))}
          </div>
        ))}
      </div>

      {hasMore && (
        <div className="mt-10 flex items-center justify-center">
          <button
            type="button"
            onClick={() =>
              setVisibleLimit((prev) => Math.min(items.length, prev + BATCH_STEP))
            }
            className="px-6 py-2.5 text-xs font-mono border border-neutral-300 dark:border-neutral-700 text-neutral-800 dark:text-neutral-200 hover:border-neutral-950 dark:hover:border-white hover:bg-neutral-950 hover:text-white dark:hover:bg-neutral-100 dark:hover:text-neutral-950 transition-colors cursor-pointer"
          >
            Load more ({displayedItems.length} / {items.length} · {remainingCount} remaining)
          </button>
        </div>
      )}
    </>
  );
}
